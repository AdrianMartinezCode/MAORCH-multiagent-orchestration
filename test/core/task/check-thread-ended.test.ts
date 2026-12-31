import { expect, it } from "vitest";
import { CheckThreadEndedQuery } from "../../../src/core/task/queries/check-thread-ended/check-thread-ended.query.ts";
import { CheckThreadEndedUseCase } from "../../../src/core/task/queries/check-thread-ended/check-thread-ended.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { InMemoryTaskRepository } from "../fakes/in-memory-task.repository.ts";

function setup() {
  const tasks = new InMemoryTaskRepository();
  return { tasks, check: new CheckThreadEndedUseCase(tasks) };
}

it.each(["canceled", "failed"] as const)(
  "says why when the thread's task is %s",
  (state) => {
    const s = setup();
    const { thread } = s.tasks.seed(aTask({ state }));
    expect(s.check.execute(new CheckThreadEndedQuery(thread))).toBe(
      `task t_1 is ${state}`,
    );
  },
);

it.each(["submitted", "working", "input-required", "completed"] as const)(
  "returns null when the thread's task is %s",
  (state) => {
    const s = setup();
    const { thread } = s.tasks.seed(aTask({ state }));
    expect(s.check.execute(new CheckThreadEndedQuery(thread))).toBeNull();
  },
);

it("returns null for a thread with no task", () => {
  const s = setup();
  expect(s.check.execute(new CheckThreadEndedQuery("chat"))).toBeNull();
});
