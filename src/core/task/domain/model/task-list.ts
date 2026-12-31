// A listing of tasks, as a caller sees it.
import type { Caller } from "../../../domain/caller.ts";
import { Task } from "./task.ts";
import { taskRelation } from "./task-relation.ts";
import { taskLine } from "./task-view.ts";

/** How many tasks a listing looks at. */
const LIST_LIMIT = 500;

/**
 * Tasks newest first: the caller's own and every task below them, or with
 * `all` every task. `open` (the default) leaves out final ones.
 */
export function listedTasks(
  tasks: {
    list(opts: { limit: number }): Task[];
    chain(id: string): Task[];
  },
  caller: Caller,
  {
    all,
    open = true,
  }: { all?: boolean | undefined; open?: boolean | undefined },
) {
  return tasks
    .list({ limit: LIST_LIMIT })
    .filter((t) => !open || !Task.isFinal(t.state))
    .filter((t) => all || taskRelation(tasks.chain(t.id), caller) !== "other")
    .map(taskLine);
}
