import type { Caller } from "../../../../core/shared/caller.ts";

/** The runs of one task, of the whole tree that a task is in, or all. */
export type RunsOf =
  | { readonly task: string }
  | { readonly tree: string }
  | "all";

export class ListRunsQuery {
  constructor(
    readonly by: Caller,
    readonly of: RunsOf,
    readonly limit: number = 20,
    /** The task an agent looks from. */
    readonly task?: string,
  ) {}
}
