import type { Team } from "../../agent/domain/model/team.ts";
import type { UseCase } from "../../shared/use-case.ts";
import type { ListTeamOverviewsQuery } from "./list-team-overviews.query.ts";

/** A valid team with the names of the workflows it attaches. */
export type TeamOverview = { team: Team; workflows: string[] };

/** The teams of core and of each plugin; a broken team file is left out. */
export interface ListTeamOverviewsPort
  extends UseCase<ListTeamOverviewsQuery, TeamOverview[]> {}
