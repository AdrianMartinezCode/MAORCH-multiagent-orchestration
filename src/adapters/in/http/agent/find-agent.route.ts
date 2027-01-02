import type { Hono } from "hono";
import type { FindAgentDetailsPort } from "../../../../core/engine/find-agent-details/find-agent-details.port.ts";
import { FindAgentDetailsQuery } from "../../../../core/engine/find-agent-details/find-agent-details.query.ts";
import { agentDetailsResponse } from "./agent-details.response.ts";

/** `GET /api/agents/:id`: everything about one agent (ADR 0045). */
export function findAgentRoute(
  app: Hono,
  findAgentDetails: FindAgentDetailsPort,
): void {
  app.get("/api/agents/:id", async (c) => {
    const found = await findAgentDetails.execute(
      new FindAgentDetailsQuery(c.req.param("id")),
    );
    return c.json(agentDetailsResponse(found));
  });
}
