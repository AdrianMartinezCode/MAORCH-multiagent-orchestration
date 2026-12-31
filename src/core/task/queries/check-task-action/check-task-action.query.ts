import type { Action } from "../../../domain/action.ts";
import type { Caller } from "../../../domain/caller.ts";

export class CheckTaskActionQuery {
  constructor(
    readonly action: Action,
    readonly actor: Caller,
    /** The thread the actor acts from; outside callers have none. */
    readonly thread?: string,
  ) {}
}
