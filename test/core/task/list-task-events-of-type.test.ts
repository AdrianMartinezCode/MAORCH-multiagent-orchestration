import { describe, expect, it } from "vitest";
import { ListTaskEventsOfTypeQuery } from "../../../src/core/task/queries/list-task-events-of-type/list-task-events-of-type.query.ts";
import { ListTaskEventsOfTypeUseCase } from "../../../src/core/task/queries/list-task-events-of-type/list-task-events-of-type.use-case.ts";
import { aTask } from "../fakes/a-task.ts";
import { InMemoryTaskRepository } from "../fakes/in-memory-task.repository.ts";

describe("ListTaskEventsOfType", () => {
  it("returns the task's events of that type only", () => {
    const tasks = new InMemoryTaskRepository();
    tasks.seed(aTask({ id: "t_1" }));
    tasks.seed(aTask({ id: "t_2" }));
    tasks.append("t_1", "plugin.landed", { checkout: "a" });
    tasks.append("t_1", "message");
    tasks.append("t_2", "plugin.landed", { checkout: "b" });
    tasks.append("t_1", "plugin.landed", { checkout: "c" });
    const list = new ListTaskEventsOfTypeUseCase(tasks);
    const query = new ListTaskEventsOfTypeQuery("t_1", "plugin.landed");
    const events = list.execute(query);
    expect(events).toEqual(tasks.eventsOfType("t_1", "plugin.landed"));
    expect(events.map((e) => e.data.checkout)).toEqual(["a", "c"]);
  });
});
