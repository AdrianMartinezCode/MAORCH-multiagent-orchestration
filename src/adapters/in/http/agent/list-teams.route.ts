import type { Hono } from "hono";
import type { LoadTeamsPort } from "../../../../core/agent/ports/in/load-teams.port.ts";
import { LoadTeamsQuery } from "../../../../core/agent/queries/load-teams/load-teams.query.ts";
import type { EntityDeps } from "../../../../core/engine/entity-use-cases.ts";
import { attachedNames } from "../../../../core/workflow/domain/model/workflow-listing.ts";
import { teamResponse } from "./team.response.ts";

/**
 * `GET /api/teams`: the valid teams of core and of each plugin, read on each
 * call; a broken team file is left out.
 */
export function listTeamsRoute(
  app: Hono,
  deps: {
    loadTeams: LoadTeamsPort;
    workflows: Pick<EntityDeps["workflows"], "workflows">;
  },
): void {
  app.get("/api/teams", (c) => {
    const { teams } = deps.loadTeams.execute(new LoadTeamsQuery());
    const listing = deps.workflows.workflows();
    return c.json(
      teams.map((team) =>
        teamResponse(team, attachedNames(listing, [`team:${team.id}`])),
      ),
    );
  });
}
