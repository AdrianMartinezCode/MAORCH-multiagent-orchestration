import type { Caller } from "../../../shared/caller.ts";

export class DecideApprovalCommand {
  constructor(
    readonly caller: Caller,
    readonly id: string,
    readonly approve: boolean,
    /** Told to the agent on a reject. */
    readonly reason?: string | undefined,
  ) {}
}
