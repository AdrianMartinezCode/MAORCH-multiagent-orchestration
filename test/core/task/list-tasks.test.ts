import { describe, expect, it } from "vitest";
import { ListTasksQuery } from "../../../src/core/task/queries/list-tasks/list-tasks.query.ts";
import { ListTasksUseCase } from "../../../src/core/task/queries/list-tasks/list-tasks.use-case.ts";
import { setup } from "./setup.ts";

describe("ListTasksUseCase", () => {
  it("lists the caller's open tasks, or every task with all", () => {
    const s = setup();
    const rows = [
      s.task("t_1"),
      s.task("t_2", "completed"),
      s.task("t_3", "working", { requestedBy: "x" }),
    ];
    const useCase = new ListTasksUseCase({
      chain: (id) => s.tasks.chain(id),
      list: () => rows,
    });
    const ids = (all?: boolean, open?: boolean) =>
      useCase
        .execute(new ListTasksQuery("boss", all, open))
        .map((t) => t.task_id);
    expect(ids()).toEqual(["t_1"]);
    expect(ids(false, false)).toEqual(["t_1", "t_2"]);
    expect(ids(true)).toEqual(["t_1", "t_3"]);
  });
});
