import { hasInbox } from "../../../../core/task/domain/model/task-notice.ts";

export const REPORT_KINDS = [
  "bug",
  "bad-decision",
  "suspicious",
  "regression",
  "other",
] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export type ReportStatus = "open" | "investigating" | "closed";
export const REPORT_STATUSES: readonly ReportStatus[] = [
  "open",
  "investigating",
  "closed",
];
export const isReportStatus = (v: unknown): v is ReportStatus =>
  REPORT_STATUSES.some((status) => status === v);
export const REPORT_VERDICTS = [
  "confirmed",
  "not-reproduced",
  "one-off",
  "not-an-agent-problem",
] as const;
export type ReportVerdict = (typeof REPORT_VERDICTS)[number];
export const REPORT_SEVERITIES = ["low", "medium", "high"] as const;
export type ReportSeverity = (typeof REPORT_SEVERITIES)[number];

/** Something someone saw go wrong in an agent or team (`eval_reports`, ADR 0173). */
export type Report = {
  /** `rp_...` */
  readonly id: string;
  /** An agent id or `team:<id>`. */
  readonly target: string;
  /** Tasks that show it. */
  readonly tasks: string[];
  readonly kind: ReportKind;
  readonly what: string;
  readonly expected: string | null;
  /** `human`, `system`, `external:<name>` or an agent id. */
  readonly reporter: string;
  /** The dedupe key of a signal the daily check found. */
  readonly signal: string | null;
  /** The task an agent reporter filed it from. */
  readonly fromTask: string | null;
  /** Where an agent reporter hears the verdict. */
  readonly replyThread: string | null;
  readonly status: ReportStatus;
  /** The eval-investigate task, once there is one. */
  readonly investigationTask: string | null;
  readonly verdict: ReportVerdict | null;
  readonly severity: ReportSeverity | null;
  readonly summary: string | null;
  readonly createdAt: string;
  readonly closedAt: string | null;
};

/** What closing a report records. */
export type ReportClose = {
  readonly verdict: ReportVerdict;
  readonly severity: ReportSeverity | null;
  readonly summary: string;
  readonly closedAt: string;
};

/** What a caller says about a report; who it is from is the trigger's to add. */
export type ReportCall = {
  target: string;
  tasks: string[];
  kind: ReportKind;
  what: string;
  expected?: string;
};

export type ReportInput = ReportCall & {
  /** `human`, `system`, `external:<name>` or an agent id. */
  reporter: string;
  /** The dedupe key of a signal. */
  signal?: string;
  /** The task an agent reporter filed it from. */
  fromTask?: string;
  /** Where an agent reporter hears the verdict. */
  replyThread?: string;
};

export type OpenOutcome = "opened" | "joined" | "investigating";

/** What opening a report did; `startError` says why an investigation that was due did not start. */
export type OpenedReport = {
  report: Report;
  outcome: OpenOutcome;
  startError?: string;
};

/** An agent may file at most this many reports from one task (ADR 0173 §5). */
export const REPORTS_PER_TASK = 3;

/** Another report on a target within this long starts an investigation. */
export const REPEAT_WINDOW_MS = 7 * 86_400_000;

/** Kinds that start an investigation on their own; the rest wait for a second report or the weekly review. */
export const COSTLY_KINDS: readonly ReportKind[] = [
  "bug",
  "bad-decision",
  "regression",
];

/** Whether a report of this kind starts an investigation, given how many reports its target had in the week before it. */
export const startsInvestigation = (
  kind: ReportKind,
  earlierInWeek: number,
): boolean => COSTLY_KINDS.includes(kind) || earlierInWeek > 0;

/** A report as it is filed: open, with no investigation and no verdict. */
export const newReport = (
  input: ReportInput,
  id: string,
  createdAt: string,
): Report => ({
  id,
  target: input.target,
  tasks: input.tasks,
  kind: input.kind,
  what: input.what,
  expected: input.expected ?? null,
  reporter: input.reporter,
  signal: input.signal ?? null,
  fromTask: input.fromTask ?? null,
  replyThread: input.replyThread ?? null,
  status: "open",
  investigationTask: null,
  verdict: null,
  severity: null,
  summary: null,
  createdAt,
  closedAt: null,
});

/** Why this verdict cannot take this severity: a confirmed one needs it and only it takes one. */
export function severityProblem(
  verdict: ReportVerdict,
  severity: ReportSeverity | undefined,
): string | null {
  if (verdict === "confirmed" && severity === undefined) {
    return "a confirmed verdict needs a severity: low, medium or high";
  }
  if (verdict !== "confirmed" && severity !== undefined) {
    return "only a confirmed verdict takes a severity";
  }
  return null;
}

/** The verdict as a reporter reads it. */
export function reportClosedMessage(report: Report): string {
  const severity = report.severity !== null ? ` (${report.severity})` : "";
  return `Report ${report.id} on ${report.target} is closed: ${report.verdict}${severity}. ${report.summary ?? ""}`.trim();
}

/** An agent that filed a report from a task; humans, the system and outside sessions hear another way. */
export const hearsByMessage = (r: Report): boolean =>
  r.replyThread !== null && r.reporter !== "system" && hasInbox(r.reporter);
