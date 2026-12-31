import type { TaskFacts } from "../../../../ports/gate.ts";
import { delegationFacts } from "../../domain/model/delegation-facts.ts";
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
    return delegationFacts(this.tasks, caller, thread);
  }
}
