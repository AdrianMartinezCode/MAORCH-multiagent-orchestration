import type { ActionOrigin } from "../../../gate/commands/authorize-action/authorize-action.command.ts";
import type { Subscriber } from "../../domain/model/subscription.ts";

export class CreateFollowedTaskCommand {
  constructor(
    /** The session that asks and then follows the task. */
    readonly who: Subscriber,
    /** An agent id, or `team:<id>`. */
    readonly agent: string,
    readonly input: string,
    readonly via: ActionOrigin,
    readonly workspace?: string,
  ) {}
}
