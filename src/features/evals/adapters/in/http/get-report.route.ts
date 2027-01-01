// One report of the inbox (ADR 0173).
import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { GetReportQuery } from "../../../queries/get-report/get-report.query.ts";
import { reportResponse } from "./report.response.ts";

export function getReportRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.get("/api/evals/reports/:id", (c) => {
    const report = deps.features.evals.reports.getReport.execute(
      new GetReportQuery(c.req.param("id")),
    );
    return report
      ? c.json(reportResponse(report))
      : c.json({ error: "no such report" }, 404);
  });
}
