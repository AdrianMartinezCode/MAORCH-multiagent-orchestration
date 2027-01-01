export const REPORT_KINDS = [
  "bug",
  "bad-decision",
  "suspicious",
  "regression",
  "other",
] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export type ReportStatus = "open" | "investigating" | "closed";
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
