import { describe, expect, it } from "vitest";
import { TaskNotFoundError } from "../../../src/core/task/domain/errors/task-not-found.error.ts";
import { ReadTaskEventsQuery } from "../../../src/core/task/queries/read-task-events/read-task-events.query.ts";
import { ReadTaskEventsUseCase } from "../../../src/core/task/queries/read-task-events/read-task-events.use-case.ts";
import { setup } from "./setup.ts";

function arrange() {
  const s = setup();
  const useCase = new ReadTaskEventsUseCase(s.tasks);
  const read = (id: string, afterSeq = 0) =>
    useCase.execute(new ReadTaskEventsQuery(id, afterSeq));
  return { ...s, read };
}

describe("ReadTaskEventsUseCase", () => {
  it("gives the events after the given seq", () => {
    const s = arrange();
    s.task("t_1");
    for (let i = 0; i < 3; i++) s.tasks.append("t_1", "message");
    expect(s.read("t_1", 1).events.map((e) => e.seq)).toEqual([2, 3]);
  });

  it("says ended when the task's state is final", () => {
    const s = arrange();
    s.task("t_1", "working");
    s.task("t_2", "completed");
    expect(s.read("t_1").ended).toBe(false);
    expect(s.read("t_2").ended).toBe(true);
  });

  it("refuses an unknown id as no task", () => {
    const s = arrange();
    expect(() => s.read("t_x")).toThrow(TaskNotFoundError);
    expect(() => s.read("t_x")).toThrow(/^no task t_x$/);
  });
});
