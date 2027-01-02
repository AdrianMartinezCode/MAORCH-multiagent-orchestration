// Opens a report, the one way in for every trigger (ADR 0173), so a report from
// a person, an outside session, an agent or the daily check meets the same noise
// control. An investigation on the target whose task is still running takes it
// (`joined`); a bug, bad-decision or regression, or the second report on the
// target within 7 days, starts one (`investigating`; the earlier open reports of
// that week go with it); any other report stays `open` for the weekly review.
// When an investigation is due but does not start the report stays `open` and
// `startError` says why.

import type { Message } from "../../../../core/message/domain/model/message.ts";
import { isEvalCaller } from "../../../../core/shared/caller.ts";
import type { Clock } from "../../../../core/shared/clock.ts";
import type { EventPublisher } from "../../../../core/shared/event.publisher.ts";
import type { IdGenerator } from "../../../../core/shared/id.generator.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { NoInvestigatorError } from "../../domain/errors/no-investigator.error.ts";
import { TooManyReportsError } from "../../domain/errors/too-many-reports.error.ts";
import { TrialNotReportableError } from "../../domain/errors/trial-not-reportable.error.ts";
import { UnknownEvidenceTaskError } from "../../domain/errors/unknown-evidence-task.error.ts";
import { UnknownReportTargetError } from "../../domain/errors/unknown-report-target.error.ts";
import {
  newReport,
  type OpenedReport,
  REPEAT_WINDOW_MS,
  REPORTS_PER_TASK,
  type Report,
  type ReportInput,
  startsInvestigation,
} from "../../domain/model/report.ts";
import type { FindTargetPort } from "../../ports/in/find-target.port.ts";
import type { OpenReportPort } from "../../ports/in/open-report.port.ts";
import type {
  StartedInvestigation,
  StartInvestigationPort,
} from "../../ports/in/start-investigation.port.ts";
import type { EvalTaskReader } from "../../ports/out/eval-task.reader.ts";
import type { ReportRepository } from "../../ports/out/report.repository.ts";
import { FindTargetQuery } from "../../queries/find-target/find-target.query.ts";
import { StartInvestigationCommand } from "../start-investigation/start-investigation.command.ts";
import type { OpenReportCommand } from "./open-report.command.ts";

const iso = (ms: number) => new Date(ms).toISOString();

export class OpenReportUseCase implements OpenReportPort {
  constructor(
    private readonly evalReports: Pick<
      ReportRepository,
      | "add"
      | "get"
      | "since"
      | "fromTask"
      | "openInvestigation"
      | "relinkStale"
      | "setInvestigation"
      | "setWorkflowProblem"
    >,
    private readonly evalTasks: Pick<
      EvalTaskReader,
      "exists" | "rootRequester"
    >,
    private readonly findTarget: FindTargetPort,
    private readonly startInvestigation: StartInvestigationPort,
    private readonly ids: Pick<IdGenerator, "uuid">,
    private readonly clock: Pick<Clock, "now">,
    private readonly unitOfWork: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  execute({
    report: input,
    investigationRefusal,
  }: OpenReportCommand): OpenedReport {
    this.check(input);
    const now = this.clock.now();
    const report = newReport(input, `rp_${this.ids.uuid()}`, iso(now));
    const queued: Message[] = [];
    const opened = this.unitOfWork.run(() =>
      this.write(report, now, investigationRefusal, queued),
    );
    for (const message of queued) {
      this.events.publish({ type: "message_queued", message });
    }
    return opened;
  }

  /** Every write of the report, one commit. `queued` is announced after it. */
  private write(
    report: Report,
    now: number,
    refusal: string | undefined,
    queued: Message[],
  ): OpenedReport {
    const { target } = report;
    const open = this.evalReports.openInvestigation(target);
    if (open !== null) {
      this.evalReports.add({
        ...report,
        status: "investigating",
        investigationTask: open,
      });
      return { report: this.written(report.id), outcome: "joined" };
    }

    const week = this.evalReports.since(target, iso(now - REPEAT_WINDOW_MS));
    this.evalReports.add(report);
    if (!startsInvestigation(report.kind, week.length)) {
      return { report, outcome: "opened" };
    }

    const started = this.investigate(report, refusal);
    if ("startError" in started) {
      return { report, outcome: "opened", startError: started.startError };
    }
    queued.push(...started.queued);
    if (started.workflowProblem !== undefined) {
      this.evalReports.setWorkflowProblem(
        report.id,
        `The investigation is a plain task, not a workflow run: ${started.workflowProblem}`,
      );
    }
    // Reports left under an investigation that ended without a verdict follow the new one.
    this.evalReports.relinkStale(target, started.taskId);
    const waiting = week.filter((r) => r.status === "open").map((r) => r.id);
    this.evalReports.setInvestigation([...waiting, report.id], started.taskId);
    return { report: this.written(report.id), outcome: "investigating" };
  }

  /** Every refusal, in order, before anything is written. */
  private check({ target, tasks, fromTask }: ReportInput): void {
    if (
      fromTask !== undefined &&
      this.evalReports.fromTask(fromTask).length >= REPORTS_PER_TASK
    ) {
      throw new TooManyReportsError(fromTask);
    }
    if (this.findTarget.execute(new FindTargetQuery(target)) === null) {
      throw new UnknownReportTargetError(target);
    }
    for (const id of tasks) {
      if (!this.evalTasks.exists(id)) throw new UnknownEvidenceTaskError(id);
      if (this.isTrial(id)) throw new TrialNotReportableError(id);
    }
    if (fromTask !== undefined && this.isTrial(fromTask)) {
      throw new TrialNotReportableError();
    }
  }

  /** A task of an eval trial: it, or the tree above it, was requested by an eval run. */
  private isTrial(taskId: string): boolean {
    return isEvalCaller(this.evalTasks.rootRequester(taskId) ?? "");
  }

  private investigate(
    report: Report,
    refusal: string | undefined,
  ): StartedInvestigation | { startError: string } {
    if (refusal !== undefined) return { startError: refusal };
    try {
      return this.startInvestigation.execute(
        new StartInvestigationCommand(report),
      );
    } catch (e) {
      if (!(e instanceof NoInvestigatorError)) throw e;
      return { startError: e.message };
    }
  }

  private written(id: string): Report {
    const report = this.evalReports.get(id);
    if (!report) throw new Error(`report ${id} was just written`);
    return report;
  }
}
