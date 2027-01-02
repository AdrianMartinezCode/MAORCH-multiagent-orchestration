import type {
  Report,
  ReportClose,
  ReportStatus,
} from "../../domain/model/report.ts";

export interface ReportRepository {
  add(report: Report): void;
  get(id: string): Report | null;
  /** Reports, newest first; `limit` caps the list. */
  list(filter: {
    target?: string;
    status?: ReportStatus;
    reporter?: string;
    limit?: number;
  }): Report[];
  /** The reports on `target` made at or after `since` (an ISO time), oldest first. */
  since(target: string, since: string): Report[];
  /** The reports an agent filed from one task, oldest first. */
  fromTask(taskId: string): Report[];
  /**
   * The investigation task of a report still investigating on `target` whose
   * task has not ended; null when none.
   */
  openInvestigation(target: string): string | null;
  /**
   * Moves the reports on `target` still investigating under a task that has
   * ended to `taskId`; answers their ids, oldest first.
   */
  relinkStale(target: string, taskId: string): string[];
  /** Links reports to an investigation task and marks them investigating. */
  setInvestigation(ids: string[], taskId: string): void;
  /**
   * Why the report's investigation is a plain task and no run. It is kept as the
   * summary until the report closes, which writes the verdict's over it.
   */
  setWorkflowProblem(id: string, problem: string): void;
  /**
   * Closes the report and every other open or investigating report that shares
   * its investigation task; answers the ids it closed, oldest first.
   */
  close(id: string, close: ReportClose): string[];
  /** A report with this signal key was made at or after `since` (an ISO time). */
  signalSeen(signal: string, since: string): boolean;
}
