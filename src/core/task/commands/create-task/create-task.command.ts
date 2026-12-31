import type { Caller } from "../../../domain/caller.ts";
import type { ActionOrigin } from "../../../gate/commands/authorize-action/authorize-action.command.ts";

export class CreateTaskCommand {
  constructor(
    readonly caller: Caller,
    /** An agent id, or `team:<id>`. */
    readonly agent: string,
    readonly input: string,
    readonly origin: ActionOrigin,
    readonly workspace?: string,
    /** A cap below the agent's own, for an eval trial (ADR 0162). */
    readonly budgetUsd?: number,
  ) {}
}
