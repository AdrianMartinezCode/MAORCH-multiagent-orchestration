// `list_reports` of an outside session: the reports it filed itself.

import { RefusedError } from "../../../../../core/shared/refused.error.ts";
import type { ExternalTool } from "../../../../types.ts";
import {
  isReportStatus,
  REPORT_STATUSES,
} from "../../../domain/model/report.ts";
import { reportView } from "../../../domain/model/report-view.ts";
import { ListReportsQuery } from "../../../queries/list-reports/list-reports.query.ts";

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
    if (status !== undefined && !isReportStatus(status)) {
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
