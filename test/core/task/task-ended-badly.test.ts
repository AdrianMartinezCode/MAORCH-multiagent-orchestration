import { describe, expect, it } from "vitest";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import { TASK_STATES } from "../../../src/core/task/domain/model/task-state.ts";

describe("Task.endedBadly", () => {
  it("is true only for a canceled or failed task", () => {
    expect(TASK_STATES.filter((state) => Task.endedBadly(state))).toEqual([
      "failed",
      "canceled",
    ]);
  });
});
