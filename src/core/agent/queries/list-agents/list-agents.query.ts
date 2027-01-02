import type { Caller } from "../../../shared/caller.ts";

export class ListAgentsQuery {
  constructor(
    readonly caller: Caller,
    /** Leaves out plugin agents whose repo does not hold this folder (ADR 0164). */
    readonly workspace?: string,
  ) {}
}
