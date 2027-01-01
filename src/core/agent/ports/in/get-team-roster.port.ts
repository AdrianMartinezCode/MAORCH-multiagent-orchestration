import type { UseCase } from "../../../shared/use-case.ts";
import type { TeamRoster } from "../../domain/model/team.ts";
import type { GetTeamRosterQuery } from "../../queries/get-team-roster/get-team-roster.query.ts";

/** Every team, each broken team file, and the agents in no team, a broken one included. */
export interface GetTeamRosterPort
  extends UseCase<GetTeamRosterQuery, TeamRoster> {}
