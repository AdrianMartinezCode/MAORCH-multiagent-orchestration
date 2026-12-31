import type { Caller } from "../../../domain/caller.ts";

export class GetTaskQuery {
  constructor(
    readonly caller: Caller,
    readonly id: string,
    /** How many of the last events to return; 0 reads none. */
    readonly recent = 20,
  ) {}
}
