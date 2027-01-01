// `list_reports` of an outside session: the reports it filed itself.

import { RefusedError } from "../../../../../core/shared/refused.error.ts";
import type { ExternalTool } from "../../../../types.ts";
import type { ReportStatus } from "../../../domain/model/report.ts";
import { reportView } from "../../../domain/model/report-view.ts";
import { ListReportsQuery } from "../../../queries/list-reports/list-reports.query.ts";

const REPORT_STATUSES: readonly ReportStatus[] = [
  "open",
  "investigating",
  "closed",
];

const isStatus = (v: unknown): v is ReportStatus =>
  (REPORT_STATUSES as readonly unknown[]).includes(v);

export const LIST_REPORTS_EXTERNAL: ExternalTool = {
  name: "list_reports",
  description:
    "The reports you filed with report_behaviour, newest first, with their status and, once closed, the verdict, severity and summary.",
  inputSchema: {
    type: "object",
    properties: {
      status: { type: "string", enum: [...REPORT_STATUSES] },
    },
  },
  async call(deps, caller, args) {
    const { status } = args;
    if (status !== undefined && !isStatus(status)) {
      throw new RefusedError(
        `status must be one of ${REPORT_STATUSES.join(", ")}`,
        "invalid",
      );
    }
    const reports = deps.features.evals.reports.listReports.execute(
      new ListReportsQuery({
        reporter: caller,
        ...(status !== undefined && { status }),
      }),
    );
    return { reports: reports.map(reportView) };
  },
};
