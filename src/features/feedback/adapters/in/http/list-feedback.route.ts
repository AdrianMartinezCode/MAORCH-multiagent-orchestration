import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { ListFeedbackRequest } from "./list-feedback.request.ts";

export function listFeedbackRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.get("/api/feedback", (c) => {
    const query = ListFeedbackRequest.parse(c.req.query()).toQuery("human");
    return c.json(deps.features.feedback.listFeedback.execute(query));
  });
}
