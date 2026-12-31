// The reads of tasks that need the store: listings, subtasks and what features
// add to a task's view.

import { registry } from "../../../features/registry.ts";
import type { Repositories } from "../../../ports/store/store.ts";
import type { Caller } from "../../domain/caller.ts";
import { Task } from "../../task/domain/model/task.ts";
import { taskRelation } from "../../task/domain/model/task-relation.ts";
import { taskLine } from "../../task/domain/model/task-view.ts";
import type { TaskServiceDeps } from "../task-service.ts";

/** The tasks a task created, oldest first. */
export const subtasksOf = (store: Pick<Repositories, "tasks">, id: string) =>
  store.tasks.children(id).map(taskLine);

/** What features show for a task in `get_task` (ADR 0128), merged in load order. */
export const featureTaskView = (
  deps: TaskServiceDeps,
  caller: Caller,
  taskId: string,
): Record<string, unknown> =>
  Object.assign(
    {},
    ...registry.externalParts.map(
      (p) => p.taskView?.(deps, caller, taskId) ?? {},
    ),
  );

/** How many tasks a listing looks at. */
const LIST_LIMIT = 500;

/**
 * Tasks newest first: the caller's own and every task below them, or with
 * `all` every task. `open` (the default) leaves out final ones.
 */
export function listTasks(
  store: Pick<Repositories, "tasks">,
  caller: Caller,
  opts: { all?: boolean; open?: boolean } = {},
) {
  const open = opts.open ?? true;
  return store.tasks
    .list({ limit: LIST_LIMIT })
    .filter((t) => !open || !Task.isFinal(t.state))
    .filter(
      (t) =>
        opts.all || taskRelation(store.tasks.chain(t.id), caller) !== "other",
    )
    .map(taskLine);
}
