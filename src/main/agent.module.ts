// The agents' use cases, built by hand over their repositories (ADR 0206).

import type { GetTeamRosterPort } from "../core/agent/ports/in/get-team-roster.port.ts";
import type { ResolveTaskTargetPort } from "../core/agent/ports/in/resolve-task-target.port.ts";
import type { AgentRepository } from "../core/agent/ports/out/agent.repository.ts";
import type { TeamRepository } from "../core/agent/ports/out/team.repository.ts";
import { CheckAgentExistsUseCase } from "../core/agent/queries/check-agent-exists/check-agent-exists.use-case.ts";
import { FindAgentUseCase } from "../core/agent/queries/find-agent/find-agent.use-case.ts";
import { FindAgentListingUseCase } from "../core/agent/queries/find-agent-listing/find-agent-listing.use-case.ts";
import { GetTeamRosterUseCase } from "../core/agent/queries/get-team-roster/get-team-roster.use-case.ts";
import { ListAgentListingsUseCase } from "../core/agent/queries/list-agent-listings/list-agent-listings.use-case.ts";
import { ListAgentSpecsUseCase } from "../core/agent/queries/list-agent-specs/list-agent-specs.use-case.ts";
import { ListAgentsUseCase } from "../core/agent/queries/list-agents/list-agents.use-case.ts";
import { ListTeamsUseCase } from "../core/agent/queries/list-teams/list-teams.use-case.ts";
import { LoadTeamsUseCase } from "../core/agent/queries/load-teams/load-teams.use-case.ts";
import { ResolveAddressUseCase } from "../core/agent/queries/resolve-address/resolve-address.use-case.ts";
import { ResolveTaskTargetUseCase } from "../core/agent/queries/resolve-task-target/resolve-task-target.use-case.ts";
import type { AgentUseCases } from "../core/engine/entity-use-cases.ts";

/** What the entry points get, `resolveTaskTarget` for the task module and the CLI's roster. */
export type AgentModule = AgentUseCases & {
  resolveTaskTarget: ResolveTaskTargetPort;
  getTeamRoster: GetTeamRosterPort;
};

export function agentModule({
  agents,
  teams,
}: {
  agents: AgentRepository;
  teams: TeamRepository;
}): AgentModule {
  const resolveAddress = new ResolveAddressUseCase(teams);
  const listListings = new ListAgentListingsUseCase(agents);
  const loadTeams = new LoadTeamsUseCase(teams);
  return {
    find: new FindAgentUseCase(agents),
    exists: new CheckAgentExistsUseCase(agents),
    listSpecs: new ListAgentSpecsUseCase(agents),
    listListings,
    findListing: new FindAgentListingUseCase(agents),
    loadTeams,
    getTeamRoster: new GetTeamRosterUseCase(loadTeams, listListings),
    listTeams: new ListTeamsUseCase(teams),
    list: new ListAgentsUseCase(agents),
    resolveAddress,
    resolveTaskTarget: new ResolveTaskTargetUseCase(agents, resolveAddress),
  };
}
