import type { TaskFacts } from "../../../../ports/gate.ts";
import type { Caller } from "../../../domain/caller.ts";
import type { Action, TeamId } from "../../../domain/types.ts";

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
