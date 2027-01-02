import type { LoadTeamsPort } from "../../agent/ports/in/load-teams.port.ts";
import { LoadTeamsQuery } from "../../agent/queries/load-teams/load-teams.query.ts";
import { recommendedShapes } from "../../workflow/domain/model/recommended-shapes.ts";
import type { ShapeRunsReader } from "../../workflow/ports/out/shape-runs.reader.ts";
import type {
  ListTeamOverviewsPort,
  TeamOverview,
} from "./list-team-overviews.port.ts";
import type { ListTeamOverviewsQuery } from "./list-team-overviews.query.ts";

export class ListTeamOverviewsUseCase implements ListTeamOverviewsPort {
  constructor(
    private readonly loadTeams: LoadTeamsPort,
    private readonly shapeRuns: Pick<ShapeRunsReader, "shapes">,
  ) {}

  execute(_query: ListTeamOverviewsQuery): TeamOverview[] {
    const { teams } = this.loadTeams.execute(new LoadTeamsQuery());
    const shapes = this.shapeRuns.shapes();
    return teams.map((team) => ({
      team,
      workflows: recommendedShapes(shapes, team.id, team.workflowNames).map(
        (s) => s.name,
      ),
    }));
  }
}
