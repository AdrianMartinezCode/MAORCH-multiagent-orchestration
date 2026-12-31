import { describe, expect, it } from "vitest";
import { GetLatestCursorQuery } from "../../../src/core/task/queries/get-latest-cursor/get-latest-cursor.query.ts";
import { GetLatestCursorUseCase } from "../../../src/core/task/queries/get-latest-cursor/get-latest-cursor.use-case.ts";
import { InMemoryTaskRepository } from "../fakes/in-memory-task.repository.ts";

describe("GetLatestCursor", () => {
  it("returns the cursor of the latest task event, 0 with none", () => {
    const tasks = new InMemoryTaskRepository();
    const latest = new GetLatestCursorUseCase(tasks);
    expect(latest.execute(new GetLatestCursorQuery())).toBe(0);
    tasks.append("t_1", "task.state", { state: "working" });
    tasks.append("t_2", "task.state", { state: "working" });
    expect(latest.execute(new GetLatestCursorQuery())).toBe(2);
  });
});
