import { describe, expect, it } from "vitest";
import { stillAsks } from "../../../src/core/task/domain/model/task-event.ts";
import { aTaskEvent } from "../fakes/a-task-event.ts";

const state = (seq: number, value: string) =>
  aTaskEvent({ seq, type: "task.state", data: { state: value } });

describe("stillAsks", () => {
  it("holds while the last state event is the question asked", () => {
    const events = [state(4, "input-required"), aTaskEvent({ seq: 5 })];
    expect(stillAsks(events, 4)).toBe(true);
  });

  it("does not hold once the task moved on", () => {
    const moved = [state(4, "input-required"), state(5, "working")];
    expect(stillAsks(moved, 4)).toBe(false);
    const again = [state(4, "input-required"), state(6, "input-required")];
    expect(stillAsks(again, 4)).toBe(false);
  });

  it("does not hold for a state that asks nothing", () => {
    expect(stillAsks([state(4, "working")], 4)).toBe(false);
    expect(stillAsks([], 4)).toBe(false);
  });
});
