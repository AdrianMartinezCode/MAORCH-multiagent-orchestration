import type { Caller } from "../../../domain/caller.ts";
import type { ActionOrigin } from "../../../gate/commands/authorize-action/authorize-action.command.ts";

export class CancelTaskCommand {
  constructor(
    readonly caller: Caller,
    readonly taskId: string,
    readonly origin: ActionOrigin,
  ) {}
}
