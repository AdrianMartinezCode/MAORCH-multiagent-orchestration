// The task feed: the milestone lines a caller reads about its tasks.

import type { Repositories } from "../../ports/store/store.ts";
import type { Caller } from "../domain/caller.ts";
import type { Task } from "../task/domain/model/task.ts";
import { milestoneLine } from "../task/domain/model/task-milestone.ts";

/** Whether `caller` created the task or one above it. */
export function concerns(
  store: Pick<Repositories, "tasks">,
  caller: Caller,
  task: Task,
): boolean {
  return store.tasks.chain(task.id).some((t) => t.requestedBy === caller);
}

/** Milestone lines for `caller` after a store-wide cursor, and the next cursor. */
export function feedSince(
  store: Pick<Repositories, "tasks">,
  caller: Caller,
  cursor: number,
): { lines: string[]; cursor: number } {
  const events = store.tasks.eventsSince(cursor);
  const lines: string[] = [];
  const tasks = new Map<string, Task | null>();
  for (const e of events) {
    if (!tasks.has(e.taskId)) {
      const task = store.tasks.get(e.taskId);
      tasks.set(e.taskId, task && concerns(store, caller, task) ? task : null);
    }
    const task = tasks.get(e.taskId);
    const line = task && milestoneLine(task, e);
    if (line) lines.push(line);
  }
  return { lines, cursor: events.at(-1)?.cursor ?? cursor };
}
