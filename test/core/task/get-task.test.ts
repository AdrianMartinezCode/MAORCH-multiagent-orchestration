import { describe, expect, it } from "vitest";
import { GetTaskQuery } from "../../../src/core/task/queries/get-task/get-task.query.ts";
import { GetTaskUseCase } from "../../../src/core/task/queries/get-task/get-task.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { InMemoryTaskRepository } from "../fakes/in-memory-task.repository.ts";

/** Counts how often the events were read. */
class CountedTasks extends InMemoryTaskRepository {
  reads = 0;

  override events(...args: Parameters<InMemoryTaskRepository["events"]>) {
    this.reads += 1;
    return super.events(...args);
  }
}

describe("GetTaskUseCase", () => {
  const make = () => {
    const tasks = new CountedTasks();
    tasks.seed(aTask({ id: "t_1", requestedBy: "boss" }));
    for (let n = 1; n <= 25; n++) tasks.append("t_1", "message", { n });
    return { useCase: new GetTaskUseCase(tasks), tasks };
  };

  it("returns the task with its last 20 events", () => {
    const { useCase } = make();
    const got = useCase.execute(new GetTaskQuery("boss", "t_1"));
    expect(got.task.id).toBe("t_1");
    expect(got.events).toHaveLength(20);
    expect(got.events[0]?.seq).toBe(6);
  });

  it("reads no events when recent is 0", () => {
    const { useCase, tasks } = make();
    const got = useCase.execute(new GetTaskQuery("boss", "t_1", 0));
    expect(got.events).toEqual([]);
    expect(tasks.reads).toBe(0);
  });

  it("hides a task the caller did not ask for", () => {
    const { useCase } = make();
    expect(() => useCase.execute(new GetTaskQuery("other", "t_1"))).toThrow(
      "no task t_1 of yours",
    );
  });
});
