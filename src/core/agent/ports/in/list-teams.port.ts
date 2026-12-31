import type { UseCase } from "../../../shared/use-case.ts";
import type { TeamEntry } from "../../domain/model/team-entry.ts";
import type { ListTeamsQuery } from "../../queries/list-teams/list-teams.query.ts";

/** Every valid team, with whether its lead accepts tasks from the caller. */
export interface ListTeamsPort extends UseCase<ListTeamsQuery, TeamEntry[]> {}
