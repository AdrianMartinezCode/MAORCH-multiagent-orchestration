// A cut log may miss a running turn: the thread's own rows say what runs in it.
import { describe, expect, it } from "vitest";
import {
  initialState,
  LOG_LIMIT,
  reducer,
  shownState,
  type UiState,
} from "../src/model.ts";
import type { AgentCard, LogRow } from "../src/wire.ts";
import { AT, message } from "./page-harness.tsx";

const planner = { id: "planner", state: "thinking" } as AgentCard;
/** A log at its limit, all of another thread and all done. */
const full = Array.from({ length: LOG_LIMIT }, (_, i) =>
  message({ id: `n${i}`, thread: "t2" }),
);
const cut = (selected: string) =>
  reducer({ ...initialState, selected }, { type: "log", rows: full });
const threadRows = (state: UiState, thread: string, rows: LogRow[]) =>
  reducer(state, { type: "threadRows", thread, rows });
const whole = (state: UiState, thread: string, status: "loading" | "ready") =>
  reducer(state, { type: "whole", whole: { thread, status } });

describe("running turns in a cut log", () => {
  it("adds the thinking row from the thread's own rows", () => {
    const loaded = cut("t1");
    expect(loaded.cut).toBe(true);
    const state = threadRows(loaded, "t1", [
      message({ status: "claimed" }),
      message({ id: "m2", status: "queued" }),
      message({ id: "m3", to: "human", status: "claimed" }),
      message({ id: "m4", to: "external:x", status: "claimed" }),
    ]);
    expect(Object.keys(state.thinking)).toEqual(["m1"]);
    expect(state.thinking.m1).toMatchObject({ to: "planner", thread: "t1" });
  });

  it("drops the thinking row of a message the thread rows show ended", () => {
    const started = (id: string, state: UiState) =>
      reducer(state, {
        type: "event",
        event: {
          type: "turn_started",
          at: AT,
          agent: "planner",
          message: { id, thread: "t1", to: "planner" },
        } as never,
      });
    const running = started("m2", started("m1", cut("t1")));
    const state = threadRows(running, "t1", [
      message({ status: "done" }),
      message({ id: "m2", status: "failed", lastError: "boom" }),
    ]);
    expect(state.thinking).toEqual({});
  });

  const finished = (state: UiState, status: string) =>
    reducer(state, {
      type: "event",
      event: {
        type: "turn_finished",
        at: AT,
        agent: "planner",
        messageId: "m1",
        status,
      } as never,
    });

  it("gets no thinking row from thread rows answered after its end", () => {
    const loaded = cut("t1");
    const state = reducer(finished(loaded, "done"), {
      type: "threadRows",
      thread: "t1",
      rows: [
        message({ status: "claimed" }),
        message({ id: "m2", status: "claimed" }),
      ],
      since: loaded.ended,
    });
    expect(Object.keys(state.thinking)).toEqual(["m2"]);
  });

  it("gets a row from thread rows when it was released before the request and claimed again", () => {
    const released = finished(cut("t1"), "released");
    const state = reducer(released, {
      type: "threadRows",
      thread: "t1",
      rows: [message({ status: "claimed" })],
      since: released.ended,
    });
    expect(state.thinking.m1).toMatchObject({ to: "planner", thread: "t1" });
  });

  it("reads idle once the whole thread is read and only a queued message is in it", () => {
    const loading = whole(cut("t9"), "t9", "loading");
    expect(shownState(loading, planner, "t9")).toBe("thinking");
    const state = whole(
      threadRows(loading, "t9", [message({ thread: "t9", status: "queued" })]),
      "t9",
      "ready",
    );
    expect(state.thinking).toEqual({});
    // Another thread is still not fully known.
    expect(shownState(state, planner, "t8")).toBe("thinking");
    expect(shownState(state, planner, "t9")).toBe("idle");
  });

  it("reads idle in a thread of a complete log that shows no turn", () => {
    expect(shownState(initialState, planner, "t9")).toBe("thinking");
    const state = reducer(initialState, { type: "log", rows: [message({})] });
    expect(shownState(state, planner, "t9")).toBe("idle");
  });
});
