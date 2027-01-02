import type { Caller } from "../../../../core/shared/caller.ts";

export class GetRunQuery {
  constructor(
    readonly runId: string,
    readonly by: Caller,
    /** The task an agent looks from. */
    readonly task?: string,
  ) {}
}
