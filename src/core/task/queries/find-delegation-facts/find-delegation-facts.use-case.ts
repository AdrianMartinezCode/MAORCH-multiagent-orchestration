// What the delegation guards (ADR 0067) need from the tasks, computed before
// a decision: the parent chain, open tasks and budget left. Prolog decides.
import type { TaskFacts } from "../../../gate/ports/out/action.policy.ts";
import { Task } from "../../domain/model/task.ts";
import { budgetLeft } from "../../domain/model/task-budget.ts";
import type { FindDelegationFactsPort } from "../../ports/in/find-delegation-facts.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { FindDelegationFactsQuery } from "./find-delegation-facts.query.ts";

/** Facts for a `create_task` by `caller`, acting from `thread` (none for outside callers). */
export class FindDelegationFactsUseCase implements FindDelegationFactsPort {
  constructor(
    private readonly tasks: Pick<
      TaskRepository,
      "chain" | "children" | "openCount"
    >,
  ) {}

  execute({ caller, thread }: FindDelegationFactsQuery): TaskFacts {
    const parentId = thread === undefined ? null : Task.idOf(thread);
    const chain = parentId ? this.tasks.chain(parentId) : [];
    const parent = chain[0];
    const left = parent && budgetLeft(parent, this.tasks.children(parent.id));
    return {
      depth: chain.length,
      chainAgents: [...new Set(chain.flatMap((t) => [t.agent, t.requestedBy]))],
      openTasks: this.tasks.openCount(caller),
      ...(left !== undefined && { budgetLeft: left }),
      ...(parent?.workspace && { workspace: parent.workspace }),
    };
  }
}
