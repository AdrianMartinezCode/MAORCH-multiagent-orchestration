// The reports inbox (ADR 0173, E7): one service every trigger goes through, so a
// report from a person, an outside session, an agent or the daily check meets
// the same noise control. Like findings.ts it takes the store and a few
// injected functions and nothing of the task service: starting an investigation
// and telling a reporter are done by the caller.
import type { Clock } from "../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../core/shared/id.generator.ts";
import { INVESTIGATION_BUDGET_USD } from "../domain/model/investigation.ts";
import {
  COSTLY_KINDS,
  hearsByMessage,
  newReport,
  type OpenOutcome,
  REPEAT_WINDOW_MS,
  type ReportCall,
  type ReportInput,
  reportClosedMessage,
  severityProblem,
  startsInvestigation,
} from "../domain/model/report.ts";
import { type ReportView, reportView } from "../domain/model/report-view.ts";
import type { EvalTaskReader } from "../ports/out/eval-task.reader.ts";
import type { ReportRepository } from "../ports/out/report.repository.ts";
import {
  REPORT_KINDS,
  REPORT_SEVERITIES,
  REPORT_VERDICTS,
  type ReportKind,
  type ReportRecord,
  type ReportSeverity,
  type ReportVerdict,
} from "../ports/store.ts";

export {
  COSTLY_KINDS,
  INVESTIGATION_BUDGET_USD,
  type OpenOutcome,
  REPEAT_WINDOW_MS,
  type ReportCall,
  type ReportInput,
  type ReportView,
  reportClosedMessage,
  reportView,
};

const text = (v: unknown): v is string =>
  typeof v === "string" && v.trim() !== "";

const EVAL_TRIAL = "evals:";

export type CloseReport = {
  reportId: string;
  verdict: ReportVerdict;
  severity?: ReportSeverity;
  summary: string;
};

type Parsed<T> = { action: T } | { error: string };

export function parseReport(args: Record<string, unknown>): Parsed<ReportCall> {
  const { target, task_ids, kind, what, expected } = args;
  if (!text(target) || !text(what)) {
    return { error: "report_behaviour needs a non-empty 'target' and 'what'" };
  }
  if (!REPORT_KINDS.includes(kind as ReportKind)) {
    return {
      error: `report_behaviour's 'kind' must be one of ${REPORT_KINDS.join(", ")}`,
    };
  }
  if (
    task_ids !== undefined &&
    (!Array.isArray(task_ids) || !task_ids.every(text))
  ) {
    return {
      error:
        "report_behaviour's 'task_ids' must be a list of non-empty task ids",
    };
  }
  if (expected !== undefined && !text(expected)) {
    return {
      error: "report_behaviour's 'expected' must be a non-empty string",
    };
  }
  const tasks = [...new Set((task_ids as string[] | undefined) ?? [])].map(
    (t) => t.trim(),
  );
  return {
    action: {
      target: target.trim(),
      tasks,
      kind: kind as ReportKind,
      what: what.trim(),
      ...(expected !== undefined && { expected: expected.trim() }),
    },
  };
}

export function parseCloseReport(
  args: Record<string, unknown>,
): Parsed<CloseReport> {
  const { report_id, verdict, severity, summary } = args;
  if (!text(report_id) || !text(summary)) {
    return {
      error: "close_report needs a non-empty 'report_id' and 'summary'",
    };
  }
  if (!REPORT_VERDICTS.includes(verdict as ReportVerdict)) {
    return {
      error: `close_report's 'verdict' must be one of ${REPORT_VERDICTS.join(", ")}`,
    };
  }
  if (
    severity !== undefined &&
    !REPORT_SEVERITIES.includes(severity as ReportSeverity)
  ) {
    return {
      error: `close_report's 'severity' must be one of ${REPORT_SEVERITIES.join(", ")}`,
    };
  }
  return {
    action: {
      reportId: report_id.trim(),
      verdict: verdict as ReportVerdict,
      ...(severity !== undefined && { severity: severity as ReportSeverity }),
      summary: summary.trim(),
    },
  };
}

export type ReportDeps = {
  evalReports: Pick<
    ReportRepository,
    | "add"
    | "get"
    | "since"
    | "openInvestigation"
    | "relinkStale"
    | "setInvestigation"
    | "close"
  >;
  evalTasks: Pick<EvalTaskReader, "exists" | "rootRequester">;
  ids: Pick<IdGenerator, "uuid">;
  clock: Pick<Clock, "now">;
  /** An agent id or `team:<id>` this server has. */
  knownTarget(target: string): boolean;
  /** Starts the eval-investigate task for a report; the id of the task, or why not. */
  startInvestigation(
    report: ReportRecord,
  ): { taskId: string } | { error: string };
  /** Posts `message` in the thread of the task that asked, waking its agent. */
  deliver(thread: string, message: string): void;
};

const iso = (ms: number) => new Date(ms).toISOString();

/** A task of an eval trial: it, or the tree above it, was requested by an eval run. */
function isTrial(deps: Pick<ReportDeps, "evalTasks">, taskId: string): boolean {
  return deps.evalTasks.rootRequester(taskId)?.startsWith(EVAL_TRIAL) === true;
}

/**
 * Opens a report. In order: an investigation on the target whose task is still
 * running takes it
 * (`joined`); a bug, bad-decision or regression, or the second report on the
 * target within 7 days, starts one (`investigating`; the earlier open reports
 * of that week go with it); any other report stays `open` for the weekly
 * review. When an investigation is due but cannot start the report stays
 * `open` and `startError` says why.
 */
export function openReport(
  deps: ReportDeps,
  input: ReportInput,
):
  | { report: ReportRecord; outcome: OpenOutcome; startError?: string }
  | { error: string } {
  const { evalReports, evalTasks } = deps;
  const { target } = input;
  if (!deps.knownTarget(target)) {
    return { error: `no agent or team ${target}` };
  }
  for (const id of input.tasks) {
    if (!evalTasks.exists(id)) return { error: `no task ${id}` };
    if (isTrial(deps, id)) {
      return {
        error: `task ${id} belongs to an eval run, which reports refuse`,
      };
    }
  }
  if (input.fromTask !== undefined && isTrial(deps, input.fromTask)) {
    return { error: "a task of an eval run does not report" };
  }

  const now = deps.clock.now();
  const report = newReport(input, `rp_${deps.ids.uuid()}`, iso(now));

  const open = evalReports.openInvestigation(target);
  if (open !== null) {
    evalReports.add({
      ...report,
      status: "investigating",
      investigationTask: open,
    });
    return { report: read(deps, report.id), outcome: "joined" };
  }

  const week = evalReports.since(target, iso(now - REPEAT_WINDOW_MS));
  evalReports.add(report);
  if (!startsInvestigation(report.kind, week.length)) {
    return { report, outcome: "opened" };
  }

  const started = deps.startInvestigation(report);
  if ("error" in started) {
    return { report, outcome: "opened", startError: started.error };
  }
  // Reports left under an investigation that ended without a verdict follow the new one.
  evalReports.relinkStale(target, started.taskId);
  const waiting = week.filter((r) => r.status === "open").map((r) => r.id);
  evalReports.setInvestigation([...waiting, report.id], started.taskId);
  return { report: read(deps, report.id), outcome: "investigating" };
}

const read = (
  deps: Pick<ReportDeps, "evalReports">,
  id: string,
): ReportRecord => {
  const report = deps.evalReports.get(id);
  if (!report) throw new Error(`report ${id} was just written`);
  return report;
};

/**
 * Closes the report with a verdict, and every report that shares its
 * investigation; each agent reporter hears the verdict in its thread. A
 * confirmed verdict needs a severity and only it takes one.
 */
export function closeReport(
  deps: Pick<ReportDeps, "evalReports" | "clock" | "deliver">,
  action: CloseReport,
): { closed: string[] } | { error: string } {
  const { evalReports } = deps;
  const own = evalReports.get(action.reportId);
  if (!own) return { error: `no report ${action.reportId}` };
  if (own.status === "closed") {
    return { error: `report ${action.reportId} is already closed` };
  }
  const problem = severityProblem(action.verdict, action.severity);
  if (problem !== null) return { error: problem };
  const closed = evalReports.close(action.reportId, {
    verdict: action.verdict,
    severity: action.severity ?? null,
    summary: action.summary,
    closedAt: iso(deps.clock.now()),
  });
  for (const id of closed) {
    const report = evalReports.get(id);
    if (report && hearsByMessage(report) && report.replyThread !== null) {
      deps.deliver(report.replyThread, reportClosedMessage(report));
    }
  }
  return { closed };
}
