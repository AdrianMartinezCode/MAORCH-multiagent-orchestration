import type {
  Report,
  ReportKind,
  ReportSeverity,
  ReportVerdict,
} from "./report.ts";

/** A report as the API and `list_reports` show it (docs/guides/evals.md). */
export type ReportView = {
  id: string;
  target: string;
  tasks: string[];
  kind: ReportKind;
  what: string;
  expected: string | null;
  reporter: string;
  status: Report["status"];
  investigation_task: string | null;
  verdict: null | {
    verdict: ReportVerdict;
    severity: ReportSeverity | null;
    summary: string;
    closed_at: string;
  };
  created_at: string;
};

export function reportView(r: Report): ReportView {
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
  };
}
