// The reports inbox (ADR 0173): read from the store, newest first.
import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import type { ReportStatus } from "../../../domain/model/report.ts";
import { reportView } from "../../../domain/model/report-view.ts";
import { ListReportsQuery } from "../../../queries/list-reports/list-reports.query.ts";

const REPORT_STATUSES: readonly ReportStatus[] = [
  "open",
  "investigating",
  "closed",
];

const isStatus = (v: string): v is ReportStatus =>
  (REPORT_STATUSES as readonly string[]).includes(v);

/** How many reports the inbox lists unless asked for fewer or more. */
const REPORTS_LIMIT = 50;

export function listReportsRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.get("/api/evals/reports", (c) => {
    const target = c.req.query("target");
    const status = c.req.query("status");
    if (status !== undefined && !isStatus(status)) {
      return c.json(
        { error: `status must be one of ${REPORT_STATUSES.join(", ")}` },
        400,
      );
    }
    const raw = c.req.query("limit");
    const limit = raw === undefined ? REPORTS_LIMIT : Number(raw);
    if (raw?.trim() === "" || !Number.isInteger(limit) || limit < 1) {
      return c.json({ error: "limit must be a whole number above 0" }, 400);
    }
    const reports = deps.features.evals.reports.listReports.execute(
      new ListReportsQuery({
        ...(target && { target }),
        ...(status !== undefined && { status }),
        limit,
      }),
    );
    return c.json({ reports: reports.map(reportView) });
  });
}
