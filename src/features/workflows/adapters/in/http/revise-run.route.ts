import type { Hono } from "hono";
import { wrongShape } from "../../../../../adapters/in/http/error.mapper.ts";
import type { RunResponse } from "../../../../../contract/runs.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { sentRecord } from "../../../domain/model/run-record.ts";
import { GetRunQuery } from "../../../queries/get-run/get-run.query.ts";
import { ReviseRunRequest } from "./revise-run.request.ts";

export function reviseRunRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.post("/api/workflow-runs/:id/revise", async (c) => {
    const body = await c.req.json().catch(() => null);
    const request = ReviseRunRequest.parse(body);
    const id = c.req.param("id");
    const { runs } = deps.features;
    const record = () => runs.get.execute(new GetRunQuery(id, "human"));
    // A run that is not there is not found, as on the other routes.
    record();
    const answer = await runs.revise.execute(request.toCommand(id));
    if (answer.kind === "refused") {
      throw wrongShape(
        answer.problems.map((p) => `${p.at}: ${p.problem}`).join("\n"),
      );
    }
    const run: RunResponse = sentRecord(record());
    return c.json(run);
  });
}
