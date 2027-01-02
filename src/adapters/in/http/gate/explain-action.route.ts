import type { Hono } from "hono";
import type { ExplainActionPort } from "../../../../core/gate/ports/in/explain-action.port.ts";
import { ExplainActionRequest } from "./explain-action.request.ts";

export function explainActionRoute(
  app: Hono,
  explainAction: ExplainActionPort,
): void {
  app.post("/api/gate/explain", async (c) => {
    const body: unknown = await c.req.json().catch(() => null);
    const query = ExplainActionRequest.parse(body).toQuery();
    return c.json(explainAction.execute(query));
  });
}
