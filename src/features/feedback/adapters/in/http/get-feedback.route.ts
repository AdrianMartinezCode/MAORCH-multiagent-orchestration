import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { GetFeedbackQuery } from "../../../queries/get-feedback/get-feedback.query.ts";

export function getFeedbackRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.get("/api/feedback/:id", (c) => {
    const feedback = deps.features.feedback.getFeedback.execute(
      new GetFeedbackQuery(c.req.param("id")),
    );
    if (!feedback) return c.json({ error: "no such feedback" }, 404);
    return c.json(feedback);
  });
}
