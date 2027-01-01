import { describe, expect, it } from "vitest";
import { ListRecentTasksQuery } from "../../../src/core/task/queries/list-recent-tasks/list-recent-tasks.query.ts";
import { ListRecentTasksUseCase } from "../../../src/core/task/queries/list-recent-tasks/list-recent-tasks.use-case.ts";
import { setup } from "./setup.ts";

describe("ListRecentTasksUseCase", () => {
  it("lists newest first, every unfinished task and at most limit finished", () => {
    const s = setup();
    const at = (day: number) => ({
      createdAt: `2026-01-0${day}T00:00:00.000Z`,
    });
    s.task("t_1", "working", at(1));
    s.task("t_2", "completed", at(2));
    s.task("t_3", "completed", at(3));
    s.task("t_4", "submitted", at(4));
    const useCase = new ListRecentTasksUseCase(s.tasks);
    const ids = useCase.execute(new ListRecentTasksQuery(1)).map((t) => t.id);
    expect(ids).toEqual(["t_4", "t_3", "t_1"]);
  });
});
