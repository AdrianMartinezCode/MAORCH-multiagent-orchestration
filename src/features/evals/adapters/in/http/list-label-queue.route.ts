// The judged items that wait for the human's label: first where the judge and the rating disagree, then the newest.
import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { ListLabelQueueQuery } from "../../../queries/list-label-queue/list-label-queue.query.ts";

export function listLabelQueueRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.get("/api/evals/labels/queue", (c) => {
    const raw = c.req.query("limit");
    const limit = raw === undefined ? undefined : Number(raw);
    if (
      limit !== undefined &&
      (raw?.trim() === "" || !Number.isInteger(limit) || limit < 1)
    ) {
      return c.json({ error: "limit must be a whole number above 0" }, 400);
    }
    return c.json(
      deps.features.evals.labels.listLabelQueue.execute(
        new ListLabelQueueQuery(limit),
      ),
    );
  });
}
