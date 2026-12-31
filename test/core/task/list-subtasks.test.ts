import { describe, expect, it } from "vitest";
import { ListSubtasksQuery } from "../../../src/core/task/queries/list-subtasks/list-subtasks.query.ts";
import { ListSubtasksUseCase } from "../../../src/core/task/queries/list-subtasks/list-subtasks.use-case.ts";
import { setup } from "./setup.ts";

describe("ListSubtasksUseCase", () => {
  it("lists the tasks a task created", () => {
    const s = setup();
    s.task("t_1");
    s.task("t_2", "working", { parentTaskId: "t_1" });
    s.task("t_3");
    const got = new ListSubtasksUseCase(s.tasks).execute(
      new ListSubtasksQuery("t_1"),
    );
    expect(got.map((t) => t.task_id)).toEqual(["t_2"]);
  });
});
