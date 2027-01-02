import type { Caller } from "../../../../core/shared/caller.ts";

export class CancelRunCommand {
  constructor(
    readonly runId: string,
    readonly by: Caller,
    /** The task an agent cancels from. */
    readonly task?: string,
    readonly reason?: string,
    /** Finds only the runs of `task` and of the tasks below it. */
    readonly ownTreeOnly?: boolean,
  ) {}
}
