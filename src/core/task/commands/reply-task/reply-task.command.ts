import type { Caller } from "../../../domain/caller.ts";
import type { ActionOrigin } from "../../../gate/commands/authorize-action/authorize-action.command.ts";

export class ReplyTaskCommand {
  constructor(
    readonly caller: Caller,
    readonly taskId: string,
    readonly message: string,
    readonly origin: ActionOrigin,
    /** The seq of the `task.state` event that put the question answered. */
    readonly asked?: number,
  ) {}
}
