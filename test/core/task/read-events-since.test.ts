import { describe, expect, it } from "vitest";
import { ReadEventsSinceQuery } from "../../../src/core/task/queries/read-events-since/read-events-since.query.ts";
import { ReadEventsSinceUseCase } from "../../../src/core/task/queries/read-events-since/read-events-since.use-case.ts";
import { InMemoryTaskRepository } from "../fakes/in-memory-task.repository.ts";

describe("ReadEventsSince", () => {
  it("returns every task's events after the cursor, up to the limit", () => {
    const tasks = new InMemoryTaskRepository();
    for (const id of ["t_1", "t_2", "t_3", "t_4"]) {
      tasks.append(id, "task.state", { state: "working" });
    }
    const events = new ReadEventsSinceUseCase(tasks).execute(
      new ReadEventsSinceQuery(1, 2),
    );
    expect(events.map((e) => [e.cursor, e.taskId])).toEqual([
      [2, "t_2"],
      [3, "t_3"],
    ]);
  });
});
