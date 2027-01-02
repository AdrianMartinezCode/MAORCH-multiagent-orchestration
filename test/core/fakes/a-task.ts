import { Task } from "../../../src/core/task/domain/model/task.ts";

/** A `working` task of the agent `worker`, asked for by the agent `boss`. */
export function aTask(over: Partial<Task> = {}): Task {
  const id = over.id ?? "t_1";
  return {
    id,
    agent: "worker",
    requestedBy: "boss",
    thread: Task.threadOf(id),
    input: "do it",
    state: "working",
    costUsd: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}
