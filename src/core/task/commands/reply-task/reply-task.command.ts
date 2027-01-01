import type { Caller } from "../../../shared/caller.ts";

export class ReplyTaskCommand {
  constructor(
    readonly caller: Caller,
    readonly taskId: string,
    readonly message: string,
    /** The seq of the `task.state` event that put the question answered. */
    readonly asked?: number,
  ) {}
}
