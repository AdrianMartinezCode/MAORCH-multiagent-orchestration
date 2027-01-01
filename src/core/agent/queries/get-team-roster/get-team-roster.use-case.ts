import { agentsWithoutTeam, type TeamRoster } from "../../domain/model/team.ts";
import type { GetTeamRosterPort } from "../../ports/in/get-team-roster.port.ts";
import type { ListAgentListingsPort } from "../../ports/in/list-agent-listings.port.ts";
import type { LoadTeamsPort } from "../../ports/in/load-teams.port.ts";
import { ListAgentListingsQuery } from "../list-agent-listings/list-agent-listings.query.ts";
import { LoadTeamsQuery } from "../load-teams/load-teams.query.ts";
import type { GetTeamRosterQuery } from "./get-team-roster.query.ts";

export class GetTeamRosterUseCase implements GetTeamRosterPort {
  constructor(
    private readonly loadTeams: LoadTeamsPort,
    private readonly listListings: ListAgentListingsPort,
  ) {}

  execute(_query: GetTeamRosterQuery): TeamRoster {
    const { teams, errors } = this.loadTeams.execute(new LoadTeamsQuery());
    const agents = this.listListings
      .execute(new ListAgentListingsQuery())
      .map((a) => a.id);
    return { teams, errors, noTeam: agentsWithoutTeam(teams, agents) };
  }
}
