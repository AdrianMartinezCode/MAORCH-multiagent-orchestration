// The human's click on a relayed answer (ADR 0144). Page token only, like every
// /api route: an outside session's token is refused before this runs.
import type { Hono } from "hono";
import type { ConfirmAnswerPort } from "../../../../core/question/ports/in/confirm-answer.port.ts";
import { ConfirmAnswerRequest } from "./confirm-answer.request.ts";

export function confirmAnswerRoute(
  app: Hono,
  confirmAnswer: ConfirmAnswerPort,
): void {
  app.post("/api/questions/:id/confirm", async (c) => {
    const body: unknown = await c.req.json().catch(() => null);
    const command = ConfirmAnswerRequest.parse(body).toCommand(
      c.req.param("id"),
    );
    return c.json(confirmAnswer.execute(command).question);
  });
}
