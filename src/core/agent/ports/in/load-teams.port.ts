import type { UseCase } from "../../../shared/use-case.ts";
import type { TeamLoad } from "../../domain/model/team.ts";
import type { LoadTeamsQuery } from "../../queries/load-teams/load-teams.query.ts";

/** Every team that loads, and the errors of those that do not (ADR 0096). */
export interface LoadTeamsPort extends UseCase<LoadTeamsQuery, TeamLoad> {}
