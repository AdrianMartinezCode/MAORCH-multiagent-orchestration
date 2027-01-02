import type { Hono } from "hono";
import type { ListTeamOverviewsPort } from "../../../../core/engine/list-team-overviews/list-team-overviews.port.ts";
import { ListTeamOverviewsQuery } from "../../../../core/engine/list-team-overviews/list-team-overviews.query.ts";
import { teamResponse } from "./team.response.ts";

/**
 * `GET /api/teams`: the valid teams of core and of each plugin, read on each
 * call; a broken team file is left out.
 */
export function listTeamsRoute(
  app: Hono,
  listTeamOverviews: ListTeamOverviewsPort,
): void {
  app.get("/api/teams", (c) =>
    c.json(
      listTeamOverviews
        .execute(new ListTeamOverviewsQuery())
        .map(({ team, workflows }) => teamResponse(team, workflows)),
    ),
  );
}
