import { describe, expect, it } from "vitest";
import { CancelTaskCommand } from "../../../src/core/task/commands/cancel-task/cancel-task.command.ts";
import { CancelTaskUseCase } from "../../../src/core/task/commands/cancel-task/cancel-task.use-case.ts";
import { InvalidTaskError } from "../../../src/core/task/domain/errors/invalid-task.error.ts";
import type { TaskChange } from "../../../src/core/task/domain/model/task-change.ts";
import { aTask } from "../fakes/a-task.ts";
import { InMemoryTaskRepository } from "../fakes/in-memory-task.repository.ts";

function setup(deny = false, reason: string | null = null) {
  const changes: TaskChange[] = [];
  const tasks = new InMemoryTaskRepository();
  const task = tasks.seed(aTask({ id: "t_1" }));
  const useCase = new CancelTaskUseCase(
    {
      execute: () => {
        if (reason) throw new InvalidTaskError(reason);
      },
    },
    {
      execute: async () => {
        if (deny) throw new Error("denied");
      },
    },
    {
      execute: (c) => {
        changes.push(...c.changes);
      },
    },
    tasks,
  );
  const run = async () =>
    useCase.execute(new CancelTaskCommand("boss", "t_1", "http"));
  return { run, changes, task };
}

describe("CancelTaskUseCase", () => {
  it("cancels the task and returns it", async () => {
    const s = setup();
    expect(await s.run()).toEqual(s.task);
    expect(s.changes).toEqual([{ op: "cancel", taskId: "t_1", by: "boss" }]);
  });

  it("refuses a missing task as invalid, not as not found", async () => {
    const s = setup(false, "no task t_1");
    await expect(s.run()).rejects.toThrow(InvalidTaskError);
    await expect(s.run()).rejects.toThrow("no task t_1");
    expect(s.changes).toEqual([]);
  });

  it("changes nothing when denied", async () => {
    const s = setup(true);
    await expect(s.run()).rejects.toThrow("denied");
    expect(s.changes).toEqual([]);
  });
});
