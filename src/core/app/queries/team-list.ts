// The teams `list_agents` returns next to the agents (ADR 0096): an outside
// session picks a team (`team:<id>`) or one agent.

import type { Definitions } from "../../../ports/definitions.ts";
import type { AgentEntry } from "../../agent/domain/model/agent-entry.ts";
import type { TeamEntry } from "../../agent/domain/model/team-entry.ts";

/**
 * Every valid team; `agents` is what `listAgents` returned for the same caller.
 * `scoped` leaves out the teams whose lead is not in `agents`, as when
 * `listAgents` was given a workspace (ADR 0164).
 */
export function listTeams(
  defs: Definitions,
  agents: AgentEntry[],
  scoped = false,
): TeamEntry[] {
  const teams = defs.teams().teams;
  return (
    scoped ? teams.filter((t) => agents.some((a) => a.id === t.lead)) : teams
  ).map((t) => ({
    id: t.id,
    name: t.name,
    description: t.description,
    lead: t.lead,
    members: t.members,
    acceptsTasks: agents.find((a) => a.id === t.lead)?.acceptsTasks ?? false,
  }));
}
