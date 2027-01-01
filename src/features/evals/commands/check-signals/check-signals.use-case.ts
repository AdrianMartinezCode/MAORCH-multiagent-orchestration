// The daily signal check (ADR 0173, E7 §8): reads the scorecards, the last week's
// tasks and the latest regression runs, and opens a `system` report for each
// signal that was not reported in the last 7 days. The same open-report as every
// other trigger decides what a report starts; only a daily cap on the
// investigations is added here.

import { DomainError } from "../../../../core/shared/domain.error.ts";
import type { Report } from "../../domain/model/report.ts";
import { runView } from "../../domain/model/run-view.ts";
import { scopeOf } from "../../domain/model/scorecard.ts";
import {
  findSignals,
  INVESTIGATIONS_PER_DAY,
  investigationsLeft,
  latestRegressionRuns,
  RECENT_MS,
  SIGNAL_HISTORY_MS,
  SIGNAL_WINDOW_MS,
  type Signal,
  type SignalInput,
  SYSTEM_REPORTER,
} from "../../domain/model/signal.ts";
import type { CheckSignalsPort } from "../../ports/in/check-signals.port.ts";
import type { GetScorecardsPort } from "../../ports/in/get-scorecards.port.ts";
import type { OpenReportPort } from "../../ports/in/open-report.port.ts";
import type { EvalRunRepository } from "../../ports/out/eval-run.repository.ts";
import type { ReportRepository } from "../../ports/out/report.repository.ts";
import type { ScorecardReader } from "../../ports/out/scorecard.reader.ts";
import { GetScorecardsQuery } from "../../queries/get-scorecards/get-scorecards.query.ts";
import { OpenReportCommand } from "../open-report/open-report.command.ts";
import type { CheckSignalsCommand } from "./check-signals.command.ts";

const iso = (ms: number) => new Date(ms).toISOString();

export class CheckSignalsUseCase implements CheckSignalsPort {
  constructor(
    private readonly scorecards: GetScorecardsPort,
    private readonly facts: Pick<ScorecardReader, "facts" | "evalTaskIds">,
    private readonly runs: Pick<EvalRunRepository, "list" | "results">,
    private readonly reports: Pick<ReportRepository, "list" | "signalSeen">,
    private readonly openReport: OpenReportPort,
  ) {}

  execute({ nowMs }: CheckSignalsCommand): Report[] {
    return this.report(findSignals(this.read(nowMs)), nowMs);
  }

  /** What the finder reads at `nowMs`. */
  private read(nowMs: number): SignalInput {
    // The check looks at no version markers, so no git history is read for it.
    const { scorecards } = this.scorecards.execute(
      new GetScorecardsQuery({ since: iso(nowMs - SIGNAL_HISTORY_MS) }, "none"),
    );
    const weekAgo = iso(nowMs - RECENT_MS);
    const evalTasks = this.facts.evalTaskIds();
    const recent = scorecards.map((c) => ({
      target: c.target,
      facts: this.facts.facts(scopeOf(c.target), weekAgo, evalTasks),
    }));
    const runs = latestRegressionRuns(this.runs.list()).map((run) => ({
      target: run.target,
      runId: run.id,
      endedAt: run.endedAt,
      cases: runView(run, this.runs.results(run.id)).cases.map((c) => ({
        caseId: c.caseId,
        passAt1: c.passAt1,
      })),
    }));
    return { nowMs, scorecards, recent, runs };
  }

  /**
   * Opens a report for each signal not seen in the last 7 days. Past the day's
   * investigations a report is still recorded, `open`, for the weekly review.
   */
  private report(signals: Signal[], nowMs: number): Report[] {
    let left = investigationsLeft(
      this.reports.list({ reporter: SYSTEM_REPORTER }),
      nowMs,
    );
    const made: Report[] = [];
    for (const signal of signals) {
      const since = iso(nowMs - SIGNAL_WINDOW_MS);
      if (this.reports.signalSeen(signal.key, since)) continue;
      try {
        const { report, outcome } = this.openReport.execute(
          new OpenReportCommand(
            {
              target: signal.target,
              tasks: signal.tasks,
              kind: signal.kind,
              what: signal.what,
              expected: signal.expected,
              reporter: SYSTEM_REPORTER,
              signal: signal.key,
            },
            left <= 0
              ? `the signal check starts at most ${INVESTIGATIONS_PER_DAY} investigations a day`
              : undefined,
          ),
        );
        if (outcome === "investigating") left--;
        made.push(report);
      } catch (e) {
        // A target no agent or team has any more, or a task that went away, is skipped.
        if (!(e instanceof DomainError)) throw e;
      }
    }
    return made;
  }
}
