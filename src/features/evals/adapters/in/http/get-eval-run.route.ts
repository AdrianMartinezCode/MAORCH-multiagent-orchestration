// One run for the page, which shows a held-out run whole (ADR 0167).
import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { GetEvalRunQuery } from "../../../queries/get-eval-run/get-eval-run.query.ts";

export function getEvalRunRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.get("/api/evals/runs/:id", (c) => {
    const view = deps.features.evals.runs.getEvalRun.execute(
      new GetEvalRunQuery(c.req.param("id")),
    );
    return view ? c.json(view) : c.json({ error: "no such run" }, 404);
  });
}
