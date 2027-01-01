import type { Hono } from "hono";
import type { ReevaluateDecisionPort } from "../../../../core/gate/ports/in/reevaluate-decision.port.ts";
import { DecisionIdRequest } from "./decision-id.request.ts";

export function reevaluateDecisionRoute(
  app: Hono,
  reevaluateDecision: ReevaluateDecisionPort,
): void {
  app.post("/api/gate/decisions/:id/reevaluate", (c) => {
    const request = DecisionIdRequest.parse(c.req.param("id"));
    return c.json(reevaluateDecision.execute(request.toReevaluateQuery()));
  });
}
