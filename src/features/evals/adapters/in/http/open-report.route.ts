// A person opens a report; the investigation, when one is due, is a task a
// running server carries out.
import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { reportView } from "../../../domain/model/report-view.ts";
import { OpenReportRequest } from "./open-report.request.ts";

export function openReportRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.post("/api/evals/reports", async (c) => {
    const body = await c.req.json().catch(() => undefined);
    const command = OpenReportRequest.parse(body).toCommand("human");
    const made = deps.features.evals.reports.openReport.execute(command);
    return c.json({
      report: reportView(made.report),
      outcome: made.outcome,
      ...(made.startError !== undefined && {
        warning: `recorded, but its investigation did not start: ${made.startError}`,
      }),
    });
  });
}
