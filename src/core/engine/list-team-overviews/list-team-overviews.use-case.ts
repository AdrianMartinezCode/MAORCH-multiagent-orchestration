import type { LoadTeamsPort } from "../../agent/ports/in/load-teams.port.ts";
import { LoadTeamsQuery } from "../../agent/queries/load-teams/load-teams.query.ts";
import { attachedNames } from "../../workflow/domain/model/workflow-listing.ts";
import type { WorkflowRepository } from "../../workflow/ports/out/workflow.repository.ts";
import type {
  ListTeamOverviewsPort,
  TeamOverview,
} from "./list-team-overviews.port.ts";
import type { ListTeamOverviewsQuery } from "./list-team-overviews.query.ts";

export class ListTeamOverviewsUseCase implements ListTeamOverviewsPort {
  constructor(
    private readonly loadTeams: LoadTeamsPort,
    private readonly workflows: Pick<WorkflowRepository, "workflows">,
  ) {}

  execute(_query: ListTeamOverviewsQuery): TeamOverview[] {
    const { teams } = this.loadTeams.execute(new LoadTeamsQuery());
    const listing = this.workflows.workflows();
    return teams.map((team) => ({
      team,
      workflows: attachedNames(listing, [`team:${team.id}`]),
    }));
  }
}
