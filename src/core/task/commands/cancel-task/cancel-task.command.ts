import type { Caller } from "../../../shared/caller.ts";

export class CancelTaskCommand {
  constructor(
    readonly caller: Caller,
    readonly taskId: string,
  ) {}
}
