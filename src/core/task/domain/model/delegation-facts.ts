// What the delegation guards (ADR 0067) need from the tasks, computed before
// a decision: the parent chain, open tasks and budget left. Prolog decides.
import type { TaskFacts } from "../../../../ports/gate.ts";
import type { Caller } from "../../../domain/caller.ts";
import { Task } from "./task.ts";
import { budgetLeft } from "./task-budget.ts";

/** Facts for a `create_task` by `caller`, acting from `thread` (none for outside callers). */
export function delegationFacts(
  tasks: {
    chain(id: string): Task[];
    children(id: string): Task[];
    openCount(requestedBy: Caller): number;
  },
  caller: Caller,
  thread?: string,
): TaskFacts {
  const parentId = thread === undefined ? null : Task.idOf(thread);
  const chain = parentId ? tasks.chain(parentId) : [];
  const parent = chain[0];
  const left = parent && budgetLeft(parent, tasks.children(parent.id));
  return {
    depth: chain.length,
    chainAgents: [...new Set(chain.flatMap((t) => [t.agent, t.requestedBy]))],
    openTasks: tasks.openCount(caller),
    ...(left !== undefined && { budgetLeft: left }),
    ...(parent?.workspace && { workspace: parent.workspace }),
  };
}
