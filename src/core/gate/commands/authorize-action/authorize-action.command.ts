import type { TeamId } from "../../../agent/domain/model/agent-id.ts";
import type { Caller } from "../../../domain/caller.ts";
import type { Action } from "../../domain/model/action.ts";
import type { TaskFacts } from "../../domain/model/gate-input.ts";

export class AuthorizeActionCommand {
  constructor(
    readonly caller: Caller,
    readonly action: Action,
    readonly facts?: TaskFacts,
    readonly team?: TeamId,
  ) {}
}
