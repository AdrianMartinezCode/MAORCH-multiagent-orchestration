import { describe, expect, it } from "vitest";
import { ListLatestTaskEventsQuery } from "../../../src/core/task/queries/list-latest-task-events/list-latest-task-events.query.ts";
import { ListLatestTaskEventsUseCase } from "../../../src/core/task/queries/list-latest-task-events/list-latest-task-events.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { InMemoryTaskRepository } from "../fakes/in-memory-task.repository.ts";

/** A task `t_1` with `total` events, and the use case over it. */
function withEvents(total: number) {
  const tasks = new InMemoryTaskRepository();
  tasks.seed(aTask({ id: "t_1" }));
  for (let n = 1; n <= total; n++) tasks.append("t_1", "message", { n });
  return new ListLatestTaskEventsUseCase(tasks);
}

describe("ListLatestTaskEvents", () => {
  it("returns the last events of the count asked for, oldest first", () => {
    const list = withEvents(5);
    const events = list.execute(new ListLatestTaskEventsQuery("t_1", 3));
    expect(events.map((e) => e.seq)).toEqual([3, 4, 5]);
  });

  it("returns the latest events of a task with more than 200", () => {
    const list = withEvents(205);
    const events = list.execute(new ListLatestTaskEventsQuery("t_1", 3));
    expect(events.map((e) => e.seq)).toEqual([203, 204, 205]);
  });
});
