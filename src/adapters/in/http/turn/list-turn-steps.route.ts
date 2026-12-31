import type { Hono } from "hono";
import type { AgentDetailsQueries } from "../../../../core/turn/ports/out/turn.reader.ts";

/** `GET /api/agents/:id/turns/:messageId/steps`: the steps of one of the agent's turns. */
export function listTurnStepsRoute(
  app: Hono,
  store: Pick<AgentDetailsQueries, "turnSteps">,
): void {
  app.get("/api/agents/:id/turns/:messageId/steps", (c) => {
    const steps = store.turnSteps(c.req.param("id"), c.req.param("messageId"));
    if (!steps) return c.json({ error: "no such turn of this agent" }, 404);
    return c.json(steps);
  });
}
