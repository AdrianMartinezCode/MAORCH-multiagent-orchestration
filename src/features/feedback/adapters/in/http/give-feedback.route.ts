import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { GiveFeedbackRequest } from "./give-feedback.request.ts";

export function giveFeedbackRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.post("/api/tasks/:id/feedback", async (c) => {
    const body = await c.req.json().catch(() => null);
    const command = GiveFeedbackRequest.parse(body).toCommand(
      "human",
      c.req.param("id"),
    );
    const out = await deps.features.feedback.giveFeedback.execute(command);
    return c.json(out, 201);
  });
}
