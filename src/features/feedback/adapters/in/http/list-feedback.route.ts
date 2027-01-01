import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { ListFeedbackQuery } from "../../../queries/list-feedback/list-feedback.query.ts";

export function listFeedbackRoute(app: Hono, deps: FeatureDeps): void {
  app.get("/api/feedback", (c) => {
    const limit = Number(c.req.query("limit") ?? 50);
    if (!Number.isInteger(limit) || limit <= 0) {
      return c.json({ error: "limit must be a positive integer" }, 400);
    }
    const task = c.req.query("task");
    const agent = c.req.query("agent");
    const status = c.req.query("status");
    return c.json(
      deps.features.feedback.listFeedback.execute(
        new ListFeedbackQuery("human", {
          limit,
          ...(task && { taskId: task }),
          ...(agent && { agent }),
          ...(status && { status }),
        }),
      ),
    );
  });
}
