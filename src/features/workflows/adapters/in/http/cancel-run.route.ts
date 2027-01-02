import type { Hono } from "hono";
import type { CancelRunResponse } from "../../../../../contract/runs.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { sentRecord } from "../../../domain/model/run-record.ts";
import { GetRunQuery } from "../../../queries/get-run/get-run.query.ts";
import { CancelRunRequest } from "./cancel-run.request.ts";

export function cancelRunRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.post("/api/workflow-runs/:id/cancel", async (c) => {
    // No body at all is a cancel without a reason.
    const text = await c.req.text();
    const body = text ? await c.req.json().catch(() => null) : {};
    const id = c.req.param("id");
    const { runs } = deps.features;
    const canceled = runs.cancel.execute(
      CancelRunRequest.parse(body).toCommand(id),
    );
    const answer: CancelRunResponse = {
      canceled,
      run: sentRecord(runs.get.execute(new GetRunQuery(id, "human"))),
    };
    return c.json(answer);
  });
}
