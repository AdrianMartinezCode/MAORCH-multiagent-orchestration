import { describe, expect, it } from "vitest";
import { TaskNotFoundError } from "../../../src/core/task/domain/errors/task-not-found.error.ts";
import { GetTaskPageQuery } from "../../../src/core/task/queries/get-task-page/get-task-page.query.ts";
import { GetTaskPageUseCase } from "../../../src/core/task/queries/get-task-page/get-task-page.use-case.ts";
import { setup } from "./setup.ts";

function arrange() {
  const s = setup();
  const useCase = new GetTaskPageUseCase(s.tasks);
  const page = (id: string) => useCase.execute(new GetTaskPageQuery(id));
  return { ...s, page };
}

describe("GetTaskPageUseCase", () => {
  it("gives the task", () => {
    const s = arrange();
    const task = s.task("t_1");
    expect(s.page("t_1").task).toEqual(task);
  });

  it("gives the task's events past the repository's default 200", () => {
    const s = arrange();
    s.task("t_1");
    for (let i = 0; i < 201; i++) s.tasks.append("t_1", "message");
    expect(s.page("t_1").events).toHaveLength(201);
  });

  it("gives the subtasks oldest first", () => {
    const s = arrange();
    s.task("t_1");
    s.task("t_2", "working", {
      parentTaskId: "t_1",
      createdAt: "2026-01-03T00:00:00.000Z",
    });
    s.task("t_3", "completed", {
      parentTaskId: "t_1",
      createdAt: "2026-01-02T00:00:00.000Z",
    });
    expect(s.page("t_1").subtasks.map((t) => t.id)).toEqual(["t_3", "t_2"]);
  });

  it("gives the tasks above it, parent first, without itself", () => {
    const s = arrange();
    s.task("t_1");
    s.task("t_2", "working", { parentTaskId: "t_1" });
    s.task("t_3", "working", { parentTaskId: "t_2" });
    expect(s.page("t_3").above.map((t) => t.id)).toEqual(["t_2", "t_1"]);
  });

  it("refuses an unknown id as no task", () => {
    const s = arrange();
    expect(() => s.page("t_x")).toThrow(TaskNotFoundError);
    expect(() => s.page("t_x")).toThrow(/^no task t_x$/);
  });
});
