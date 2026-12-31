import type { TaskFacts } from "../../ports/out/action.policy.ts";
import type { TeamId } from "../../../agent/domain/model/agent-id.ts";
import type { Action } from "../../domain/model/action.ts";
import type { Caller } from "../../../domain/caller.ts";

/** Where the call comes in: the external MCP API or the HTTP API (ADR 0128). */
export type ActionOrigin = "external" | "http";

export class AuthorizeActionCommand {
  constructor(
    readonly caller: Caller,
    readonly action: Action,
    readonly origin: ActionOrigin,
    readonly facts?: TaskFacts,
    readonly team?: TeamId,
  ) {}
}
