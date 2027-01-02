import { expect, it } from "vitest";
import type { CancelThreadPort } from "../../../src/core/engine/cancel-thread/cancel-thread.port.ts";
import { StopTaskCommand } from "../../../src/core/engine/stop-task/stop-task.command.ts";
import { StopTaskUseCase } from "../../../src/core/engine/stop-task/stop-task.use-case.ts";
import { TaskNotFoundError } from "../../../src/core/task/domain/errors/task-not-found.error.ts";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import type { TaskRepository } from "../../../src/core/task/ports/out/task.repository.ts";

const task = Task.create(
  { id: "t_1", agent: "writer", requestedBy: "human", input: "go" },
  "2026-01-01T00:00:00.000Z",
);

const setup = () => {
  let stored: Task = task;
  const cancelled: string[] = [];
  const tasks: Pick<TaskRepository, "get"> = {
    get: (id) => (id === stored.id ? stored : null),
  };
  const cancelThread: CancelThreadPort = {
    execute: ({ thread }) => {
      cancelled.push(thread);
      stored = { ...stored, state: "canceled" };
      return { messageIds: [], stopped: 0, dismissed: 0 };
    },
  };
  const stop = (id: string) =>
    new StopTaskUseCase(tasks, cancelThread).execute(new StopTaskCommand(id));
  return { cancelled, stop };
};

it("cancels the task's thread and returns the task as it is afterwards", () => {
  const { cancelled, stop } = setup();
  expect(stop("t_1")).toStrictEqual({ ...task, state: "canceled" });
  expect(cancelled).toEqual(["task:t_1"]);
});

it("refuses an unknown task and cancels nothing", () => {
  const { cancelled, stop } = setup();
  expect(() => stop("t_9")).toThrow(TaskNotFoundError);
  expect(() => stop("t_9")).toThrow(/^no such task$/);
  expect(cancelled).toEqual([]);
});
