// Runs are read only over HTTP; starting one is the CLI's and agentbus's.
import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { ListEvalRunsQuery } from "../../../queries/list-eval-runs/list-eval-runs.query.ts";

export function listEvalRunsRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.get("/api/evals/runs", (c) =>
    c.json({
      runs: deps.features.evals.runs.listEvalRuns.execute(
        new ListEvalRunsQuery(c.req.query("target")),
      ),
    }),
  );
}
