// Closes a report with a verdict, and every report that shares its
// investigation; each agent reporter hears the verdict in its thread. A
// confirmed verdict needs a severity and only it takes one.

import type { Message } from "../../../../core/message/domain/model/message.ts";
import type { Clock } from "../../../../core/shared/clock.ts";
import type { EventPublisher } from "../../../../core/shared/event.publisher.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { ApplyTaskChangesCommand } from "../../../../core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import type { ApplyTaskChangesPort } from "../../../../core/task/ports/in/apply-task-changes.port.ts";
import { ReportAlreadyClosedError } from "../../domain/errors/report-already-closed.error.ts";
import { ReportNotFoundError } from "../../domain/errors/report-not-found.error.ts";
import { VerdictSeverityError } from "../../domain/errors/verdict-severity.error.ts";
import {
  hearsByMessage,
  reportClosedMessage,
  severityProblem,
} from "../../domain/model/report.ts";
import type { CloseReportPort } from "../../ports/in/close-report.port.ts";
import type { ReportRepository } from "../../ports/out/report.repository.ts";
import type { CloseReportCommand } from "./close-report.command.ts";

export class CloseReportUseCase implements CloseReportPort {
  constructor(
    private readonly evalReports: Pick<ReportRepository, "get" | "close">,
    private readonly applyTaskChanges: ApplyTaskChangesPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly events: EventPublisher,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ reportId, verdict, severity, summary }: CloseReportCommand): {
    closed: string[];
  } {
    const own = this.evalReports.get(reportId);
    if (!own) throw new ReportNotFoundError(reportId);
    if (own.status === "closed") throw new ReportAlreadyClosedError(reportId);
    const problem = severityProblem(verdict, severity);
    if (problem !== null) throw new VerdictSeverityError(problem);
    const closedAt = new Date(this.clock.now()).toISOString();
    const queued: Message[] = [];
    // The verdict and every reply are one commit, announced after it.
    const closed = this.unitOfWork.run(() => {
      const ids = this.evalReports.close(reportId, {
        verdict,
        severity: severity ?? null,
        summary,
        closedAt,
      });
      for (const id of ids) {
        const report = this.evalReports.get(id);
        if (report && hearsByMessage(report) && report.replyThread !== null) {
          queued.push(
            ...this.tell(report.replyThread, reportClosedMessage(report)),
          );
        }
      }
      return ids;
    });
    for (const message of queued) {
      this.events.publish({ type: "message_queued", message });
    }
    return { closed };
  }

  /** Posts `message` in the thread of the task that asked, waking its agent. */
  private tell(thread: string, message: string): readonly Message[] {
    const taskId = Task.idOf(thread);
    if (!taskId) return [];
    return this.applyTaskChanges.execute(
      new ApplyTaskChangesCommand([
        { op: "reply", taskId, from: "evals:report", message },
      ]),
    ).queued;
  }
}
