import type { Hono } from "hono";
import type { ListAgentOverviewsPort } from "../../../../core/engine/list-agent-overviews/list-agent-overviews.port.ts";
import { ListAgentOverviewsQuery } from "../../../../core/engine/list-agent-overviews/list-agent-overviews.query.ts";
import { agentResponse } from "./agent.response.ts";

/** `GET /api/agents`: core's agents, then each loaded plugin's (ADR 0154). */
export function listAgentsRoute(
  app: Hono,
  listAgentOverviews: ListAgentOverviewsPort,
): void {
  app.get("/api/agents", (c) =>
    c.json(
      listAgentOverviews
        .execute(new ListAgentOverviewsQuery())
        .map(agentResponse),
    ),
  );
}
