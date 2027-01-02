import { expect, it } from "vitest";
import { taskRelation } from "../../../src/core/task/domain/model/task-relation.ts";
import { aTask } from "../fakes/a-task.ts";

const above = aTask({ id: "t_1", requestedBy: "human" });
const task = aTask({ id: "t_2", requestedBy: "boss", parentTaskId: "t_1" });

it("says whether the caller created the task, one above it, or neither", () => {
  expect(taskRelation([task, above], "boss")).toBe("own");
  expect(taskRelation([task, above], "human")).toBe("below");
  expect(taskRelation([task, above], "worker")).toBe("other");
  expect(taskRelation([], "boss")).toBeNull();
});
