import type { Caller } from "../../../shared/caller.ts";

export class CheckTargetQuery {
  constructor(
    readonly caller: Caller,
    /** As given: `task:<id>`, `t_…`, `agent:<id>` or `thread:task:<id>`. */
    readonly target: string,
  ) {}
}
