import type { Caller } from "../../../shared/caller.ts";
import type { Action } from "../../../gate/domain/model/action.ts";

export class CheckTaskActionQuery {
  constructor(
    readonly action: Action,
    readonly actor: Caller,
    /** The thread the actor acts from; outside callers have none. */
    readonly thread?: string,
  ) {}
}
