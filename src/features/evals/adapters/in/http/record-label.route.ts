// The human's label of a judged task: it joins the calibration of its judge.
import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { RecordLabelRequest } from "./record-label.request.ts";

export function recordLabelRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.post("/api/evals/labels", async (c) => {
    const body = await c.req.json().catch(() => undefined);
    const command = RecordLabelRequest.parse(body).toCommand("human");
    return c.json(deps.features.evals.labels.recordLabel.execute(command));
  });
}
