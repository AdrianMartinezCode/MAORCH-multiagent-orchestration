import type { EvalReportView } from "../../../../../contract/evals.ts";
import type { Report } from "../../../domain/model/report.ts";

/** A report as the API, the CLI and `list_reports` show it (docs/guides/evals.md). */
export type ReportResponse = EvalReportView;

export function reportResponse(r: Report): ReportResponse {
  return {
    id: r.id,
    target: r.target,
    tasks: r.tasks,
    kind: r.kind,
    what: r.what,
    expected: r.expected,
    reporter: r.reporter,
    status: r.status,
    investigation_task: r.investigationTask,
    verdict:
      r.verdict !== null && r.closedAt !== null
        ? {
            verdict: r.verdict,
            severity: r.severity,
            summary: r.summary ?? "",
            closed_at: r.closedAt,
          }
        : null,
    created_at: r.createdAt,
    ...(r.closedAt === null &&
      r.summary !== null && { workflow_note: r.summary }),
  };
}
