import { describe, expect, it } from "vitest";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import { FindThreadTaskQuery } from "../../../src/core/task/queries/find-thread-task/find-thread-task.query.ts";
import { FindThreadTaskUseCase } from "../../../src/core/task/queries/find-thread-task/find-thread-task.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { InMemoryTaskRepository } from "../fakes/in-memory-task.repository.ts";

describe("FindThreadTask", () => {
  it("returns the task of the thread, null for a thread without one", () => {
    const tasks = new InMemoryTaskRepository();
    const task = tasks.seed(aTask({ id: "t_1" }));
    const find = new FindThreadTaskUseCase(tasks);
    const found = find.execute(new FindThreadTaskQuery(Task.threadOf("t_1")));
    expect(found).toEqual(task);
    expect(find.execute(new FindThreadTaskQuery("chat"))).toBeNull();
  });
});
