// A thread the human stopped reads "cancelled", not "failed".
import { describe, expect, it } from "vitest";
import { initialState, type UiState } from "../src/model.ts";
import { statusOf } from "../src/status.ts";
import { entryState, filterCounts, listEntries } from "../src/thread-list.ts";
import type { ThreadSummary } from "../src/wire.ts";
import { message } from "./page-harness.tsx";

const summary = (failed = false): ThreadSummary => ({
  id: "t1",
  root: "human",
  title: "Plan the work",
  messages: 1,
  lastAt: "2026-12-01T10:00:00.000Z",
  active: 0,
  activeAgents: [],
  needsYou: 0,
  failed,
});
const state: UiState = {
  ...initialState,
  rows: [message({ status: "failed", lastError: "cancelled by the human" })],
};
const only = (s: UiState, thread: ThreadSummary) => {
  const [e] = listEntries(s, [thread]);
  if (!e) throw new Error("no entry");
  return e;
};

describe("a thread whose last message the human cancelled", () => {
  it("reads cancelled, in a neutral tone, and is not counted as failed", () => {
    const e = only(state, summary());
    expect(entryState(e)).toBe("cancelled");
    expect(statusOf(entryState(e)).tone).toBe("neutral");
    expect(filterCounts([e]).failed).toBe(0);
  });

  it("reads failed when the summary says failed", () => {
    expect(entryState(only(state, summary(true)))).toBe("failed");
  });

  it("reads waiting when a question is pending", () => {
    const asked: UiState = {
      ...state,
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
    expect(entryState(only(asked, summary()))).toBe("waiting");
  });
});
