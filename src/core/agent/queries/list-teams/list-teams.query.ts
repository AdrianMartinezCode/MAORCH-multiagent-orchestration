import type { AgentEntry } from "../../domain/model/agent-entry.ts";

export class ListTeamsQuery {
  constructor(
    /** What `list-agents` returned for the same caller. */
    readonly agents: AgentEntry[],
    /** Leaves out the teams whose lead is not in `agents`, as under a workspace (ADR 0164). */
    readonly scoped = false,
  ) {}
}
