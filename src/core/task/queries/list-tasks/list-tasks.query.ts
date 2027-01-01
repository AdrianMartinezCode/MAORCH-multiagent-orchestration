import type { Caller } from "../../../shared/caller.ts";

export class ListTasksQuery {
  constructor(
    readonly caller: Caller,
    /** Every task, not only the caller's own and those below them. */
    readonly all?: boolean,
    /** Leaves out final ones; true by default. */
    readonly open?: boolean,
    /** How many tasks it looks at, when the caller may not miss one. */
    readonly limit?: number,
  ) {}
}
