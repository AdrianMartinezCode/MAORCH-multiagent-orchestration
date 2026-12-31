import type { Caller } from "../../../domain/caller.ts";

export class CancelTaskCommand {
  constructor(
    readonly caller: Caller,
    readonly taskId: string,
  ) {}
}
