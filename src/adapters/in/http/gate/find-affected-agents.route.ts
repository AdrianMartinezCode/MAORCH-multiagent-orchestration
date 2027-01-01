import type { Hono } from "hono";
import type { FindAffectedAgentsPort } from "../../../../core/gate/ports/in/find-affected-agents.port.ts";
import { FindAffectedAgentsRequest } from "./find-affected-agents.request.ts";

export function findAffectedAgentsRoute(
  app: Hono,
  findAffectedAgents: FindAffectedAgentsPort,
): void {
  app.get("/api/gate/rules/affected", (c) => {
    const request = FindAffectedAgentsRequest.parse(
      c.req.query("rule"),
      c.req.query("pred"),
    );
    const found = findAffectedAgents.execute(request.toQuery());
    if (!found) return c.json({ error: "not_found" }, 404);
    return c.json(found);
  });
}
