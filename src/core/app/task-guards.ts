// What the delegation guards (ADR 0067) need from the store, computed before
// a decision: the parent chain, open tasks and budget left. Prolog decides.
import type { TaskFacts } from "../../ports/gate.ts";
import type { Repositories } from "../../ports/store/store.ts";
import type { Caller } from "../domain/caller.ts";
import { Task } from "../task/domain/model/task.ts";
import { budgetLeft } from "../task/domain/model/task-budget.ts";

/** Facts for a `create_task` by `caller`, acting from `thread` (none for outside callers). */
export function taskFacts(
  store: Pick<Repositories, "tasks">,
  caller: Caller,
  thread?: string,
): TaskFacts {
  const parentId = thread === undefined ? null : Task.idOf(thread);
  const chain = parentId ? store.tasks.chain(parentId) : [];
  const parent = chain[0];
  const left = parent && budgetLeft(parent, store.tasks.children(parent.id));
  return {
    depth: chain.length,
    chainAgents: [...new Set(chain.flatMap((t) => [t.agent, t.requestedBy]))],
    openTasks: store.tasks.openCount(caller),
    ...(left !== undefined && { budgetLeft: left }),
    ...(parent?.workspace && { workspace: parent.workspace }),
  };
}
