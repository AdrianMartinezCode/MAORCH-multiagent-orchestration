import type { Caller } from "../../../shared/caller.ts";

export class ListTasksQuery {
  constructor(
    readonly caller: Caller,
    /** Every task, not only the caller's own and those below them. */
    readonly all?: boolean,
    /** Leaves out final ones; true by default. */
    readonly open?: boolean,
  ) {}
}
