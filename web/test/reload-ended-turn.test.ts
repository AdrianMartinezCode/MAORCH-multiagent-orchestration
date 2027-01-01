// A read that started before a turn ended must not bring its thinking row back.
import { describe, expect, it } from "vitest";
import { initialState, reducer, type UiState } from "../src/model.ts";
import type { LiveEvent } from "../src/wire.ts";
import { AT, message } from "./page-harness.tsx";

const claimed = (id = "m1") => message({ id, status: "claimed" });
const finish = (state: UiState, status = "done") =>
  reducer(state, {
    type: "event",
    event: {
      type: "turn_finished",
      at: AT,
      agent: "planner",
      messageId: "m1",
      status,
    } as LiveEvent,
  });

describe("a turn that ends while the rows are being read", () => {
  it("counts the finished turns of each message", () => {
    const state = finish(finish(initialState, "released"));
    expect(state.ended).toEqual({ m1: 2 });
  });

  it("gets no thinking row from a log answered after its end", () => {
    const since = initialState.ended;
    const state = reducer(finish(initialState), {
      type: "log",
      rows: [claimed()],
      since,
    });
    expect(state.thinking).toEqual({});
  });

  it("gets a row from the log when it was released before the request and claimed again", () => {
    const released = finish(initialState, "released");
    const since = released.ended;
    expect(since).toEqual({ m1: 1 });
    const state = reducer(released, { type: "log", rows: [claimed()], since });
    expect(state.thinking.m1).toMatchObject({ to: "planner", thread: "t1" });
  });
});
