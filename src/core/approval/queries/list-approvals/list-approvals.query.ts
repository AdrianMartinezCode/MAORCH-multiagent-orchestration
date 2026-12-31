import type { Caller } from "../../../domain/caller.ts";

export class ListApprovalsQuery {
  constructor(
    /** Only those of this caller's live task trees. */
    readonly caller: Caller,
  ) {}
}
