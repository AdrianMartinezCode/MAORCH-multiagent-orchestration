import type { Effort } from "../../../agent/domain/model/agent-spec.ts";
import type { Caller } from "../../../shared/caller.ts";

export class CreateTaskCommand {
  constructor(
    readonly caller: Caller,
    /** An agent id, or `team:<id>`. */
    readonly agent: string,
    readonly input: string,
    readonly workspace?: string,
    /** A cap below the agent's own, for an eval trial (ADR 0162). */
    readonly budgetUsd?: number,
    /** The effort of the task's turns, in place of the agent's own. */
    readonly effort?: Effort,
    /** The budget a person or outside session gave; remembered on the task. */
    readonly requestedBudgetUsd?: number,
  ) {}
}
