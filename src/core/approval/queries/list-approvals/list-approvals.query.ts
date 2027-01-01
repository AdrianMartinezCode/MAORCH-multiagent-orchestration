import type { Caller } from "../../../shared/caller.ts";

export class ListApprovalsQuery {
  constructor(
    /** Only those of this caller's live task trees. */
    readonly caller: Caller,
  ) {}
}
