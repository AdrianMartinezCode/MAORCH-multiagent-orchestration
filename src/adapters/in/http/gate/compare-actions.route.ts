import type { Hono } from "hono";
import type { CompareActionsPort } from "../../../../core/gate/ports/in/compare-actions.port.ts";
import { CompareActionsRequest } from "./compare-actions.request.ts";

export function compareActionsRoute(
  app: Hono,
  compareActions: CompareActionsPort,
): void {
  app.post("/api/gate/matrix", async (c) => {
    const body: unknown = await c.req.json().catch(() => null);
    const query = CompareActionsRequest.parse(body).toQuery();
    return c.json(compareActions.execute(query));
  });
}
