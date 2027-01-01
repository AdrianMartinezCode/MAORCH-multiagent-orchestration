import type { Hono } from "hono";
import type { ListTurnStepsPort } from "../../../../core/turn/ports/in/list-turn-steps.port.ts";
import { ListTurnStepsQuery } from "../../../../core/turn/queries/list-turn-steps/list-turn-steps.query.ts";

/** `GET /api/agents/:id/turns/:messageId/steps`: the steps of one of the agent's turns. */
export function listTurnStepsRoute(
  app: Hono,
  listTurnSteps: ListTurnStepsPort,
): void {
  app.get("/api/agents/:id/turns/:messageId/steps", (c) =>
    c.json(
      listTurnSteps.execute(
        new ListTurnStepsQuery(c.req.param("id"), c.req.param("messageId")),
      ),
    ),
  );
}
