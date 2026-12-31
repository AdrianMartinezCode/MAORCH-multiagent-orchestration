import type { Caller } from "../../../domain/caller.ts";

export class ListApprovalsQuery {
  constructor(
    /** Only those of the caller's live task trees; unset lists every one. */
    readonly caller?: Caller,
  ) {}
}
