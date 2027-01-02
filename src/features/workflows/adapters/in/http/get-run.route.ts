import type { Hono } from "hono";
import type { RunResponse } from "../../../../../contract/runs.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { sentRecord } from "../../../domain/model/run-record.ts";
import { GetRunQuery } from "../../../queries/get-run/get-run.query.ts";

export function getRunRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.get("/api/workflow-runs/:id", (c) => {
    const run: RunResponse = sentRecord(
      deps.features.runs.get.execute(
        new GetRunQuery(c.req.param("id"), "human"),
      ),
    );
    return c.json(run);
  });
}
