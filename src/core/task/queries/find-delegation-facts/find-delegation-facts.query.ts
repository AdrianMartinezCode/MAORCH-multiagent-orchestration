import type { Caller } from "../../../shared/caller.ts";

export class FindDelegationFactsQuery {
  constructor(
    readonly caller: Caller,
    /** The thread the caller acts from; outside callers have none. */
    readonly thread?: string,
  ) {}
}
