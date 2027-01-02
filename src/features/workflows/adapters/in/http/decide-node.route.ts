import type { Hono } from "hono";
import { wrongShape } from "../../../../../adapters/in/http/error.mapper.ts";
import type { RunResponse } from "../../../../../contract/runs.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { sentRecord } from "../../../domain/model/run-record.ts";
import { GetRunQuery } from "../../../queries/get-run/get-run.query.ts";
import { DecideNodeRequest } from "./decide-node.request.ts";

export function decideNodeRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.post("/api/workflow-runs/:id/decide", async (c) => {
    const body = await c.req.json().catch(() => null);
    const id = c.req.param("id");
    const { runs } = deps.features;
    const answer = runs.decideNode.execute(
      DecideNodeRequest.parse(body).toCommand(id),
    );
    if (answer.kind === "refused") {
      throw wrongShape(answer.problems.join("\n"));
    }
    const run: RunResponse = sentRecord(
      runs.get.execute(new GetRunQuery(id, "human")),
    );
    return c.json(run);
  });
}
