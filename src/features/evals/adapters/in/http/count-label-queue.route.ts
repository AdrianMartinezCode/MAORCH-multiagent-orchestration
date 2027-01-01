// The nav's "N to label": the queue's length without building its items.
import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { CountLabelQueueQuery } from "../../../queries/count-label-queue/count-label-queue.query.ts";

export function countLabelQueueRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.get("/api/evals/labels/count", (c) =>
    c.json({
      total: deps.features.evals.labels.countLabelQueue.execute(
        new CountLabelQueueQuery(),
      ),
    }),
  );
}
