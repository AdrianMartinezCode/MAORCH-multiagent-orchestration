// A thread the human stopped reads "cancelled", not "failed": the summary says so.
import { describe, expect, it } from "vitest";
import { initialState, reducer, type UiState } from "../src/model.ts";
import { statusOf } from "../src/status.ts";
import { entryState, filterCounts, listEntries } from "../src/thread-list.ts";
import type { LogRow, ThreadSummary } from "../src/wire.ts";
import { message } from "./page-harness.tsx";

const summary = (
  over: Partial<ThreadSummary> & { cancelled?: boolean } = {},
): ThreadSummary => ({
  id: "t1",
  root: "human",
  title: "Plan the work",
  messages: 1,
  lastAt: "2026-12-01T10:00:00.000Z",
  active: 0,
  activeAgents: [],
  needsYou: 0,
  failed: false,
  ...over,
});
const stopped = message({
  status: "failed",
  lastError: "cancelled by the human",
});
const only = (s: UiState, thread: ThreadSummary) => {
  const [e] = listEntries(s, [thread]);
  if (!e) throw new Error("no entry");
  return e;
};
const read = (s: UiState, over: Parameters<typeof summary>[0]) =>
  entryState(only(s, summary(over)));

describe("a thread the human stopped", () => {
  it("reads cancelled, in a neutral tone, and is not counted as failed", () => {
    const e = only(initialState, summary({ cancelled: true }));
    expect(entryState(e)).toBe("cancelled");
    expect(statusOf(entryState(e)).tone).toBe("neutral");
    expect(filterCounts([e]).failed).toBe(0);
  });

  it("reads cancelled live, after the queued event and the refetched summary", () => {
    const { message: sent } = message({}) as Extract<
      LogRow,
      { type: "message" }
    >;
    const state = reducer(initialState, {
      type: "event",
      event: { type: "message_queued", at: sent.createdAt, message: sent },
    });
    expect(read(state, { cancelled: true })).toBe("cancelled");
  });

  it("reads cancelled when the rows end in another agent's done message", () => {
    const state: UiState = {
      ...initialState,
      rows: [stopped, message({ id: "m2", to: "writer", status: "done" })],
    };
    expect(read(state, { cancelled: true })).toBe("cancelled");
  });

  it("does not read cancelled from the page's rows alone", () => {
    const state: UiState = { ...initialState, rows: [stopped] };
    expect(read(state, {})).toBe("done");
  });

  it("reads running while a message is active again", () => {
    expect(read(initialState, { cancelled: true })).toBe("cancelled");
    expect(read(initialState, { cancelled: true, active: 1 })).toBe("running");
  });

  it("reads failed when the summary says failed too", () => {
    expect(read(initialState, { cancelled: true })).toBe("cancelled");
    expect(read(initialState, { cancelled: true, failed: true })).toBe(
      "failed",
    );
  });

  it("reads waiting while a question is pending", () => {
    const asked: UiState = {
      ...initialState,
      questions: [
        {
          id: "q1",
          agent: "planner",
          thread: "t1",
          messageId: "m1",
          question: "Which one?",
          options: [],
          multiple: false,
        } as unknown as UiState["questions"][number],
      ],
    };
    expect(read(initialState, { cancelled: true })).toBe("cancelled");
    expect(read(asked, { cancelled: true })).toBe("waiting");
  });
});
