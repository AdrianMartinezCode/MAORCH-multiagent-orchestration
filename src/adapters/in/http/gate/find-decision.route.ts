import type { Hono } from "hono";
import type { FindDecisionPort } from "../../../../core/gate/ports/in/find-decision.port.ts";
import { decisionResponse } from "./decision.response.ts";
import { DecisionIdRequest } from "./decision-id.request.ts";

export function findDecisionRoute(
  app: Hono,
  findDecision: FindDecisionPort,
): void {
  app.get("/api/gate/decisions/:id", (c) => {
    const query = DecisionIdRequest.parse(c.req.param("id")).toFindQuery();
    const decision = findDecision.execute(query);
    if (!decision) return c.json({ error: "not_found" }, 404);
    return c.json(decisionResponse(decision));
  });
}
