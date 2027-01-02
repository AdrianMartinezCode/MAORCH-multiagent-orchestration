import type { Hono } from "hono";
import type { ListDecisionsPort } from "../../../../core/gate/ports/in/list-decisions.port.ts";
import { decisionResponse } from "./decision.response.ts";
import { ListDecisionsRequest } from "./list-decisions.request.ts";

export function listDecisionsRoute(
  app: Hono,
  listDecisions: ListDecisionsPort,
): void {
  app.get("/api/gate/decisions", (c) => {
    const query = ListDecisionsRequest.parse((k) => c.req.query(k)).toQuery();
    const { rows, next } = listDecisions.execute(query);
    return c.json({
      decisions: rows.map(decisionResponse),
      ...(next !== undefined && { next }),
    });
  });
}
