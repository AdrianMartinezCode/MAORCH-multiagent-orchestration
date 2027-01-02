import type Database from "better-sqlite3";
import { FINAL_STATES } from "../../../../../core/task/domain/model/task-state.ts";
import type {
  Report,
  ReportClose,
  ReportKind,
  ReportSeverity,
  ReportStatus,
  ReportVerdict,
} from "../../../domain/model/report.ts";
import type { ReportRepository } from "../../../ports/out/report.repository.ts";

type ReportRow = {
  id: string;
  target: string;
  task_ids_json: string;
  kind: ReportKind;
  what: string;
  expected: string | null;
  reporter: string;
  signal: string | null;
  from_task: string | null;
  reply_thread: string | null;
  status: ReportStatus;
  investigation_task: string | null;
  verdict: ReportVerdict | null;
  severity: ReportSeverity | null;
  summary: string | null;
  created_at: string;
  closed_at: string | null;
};

const toReport = (r: ReportRow): Report => ({
  id: r.id,
  target: r.target,
  tasks: JSON.parse(r.task_ids_json) as string[],
  kind: r.kind,
  what: r.what,
  expected: r.expected,
  reporter: r.reporter,
  signal: r.signal,
  fromTask: r.from_task,
  replyThread: r.reply_thread,
  status: r.status,
  investigationTask: r.investigation_task,
  verdict: r.verdict,
  severity: r.severity,
  summary: r.summary,
  createdAt: r.created_at,
  closedAt: r.closed_at,
});

/** One placeholder per final task state, bound from `FINAL_STATES`. */
const FINAL = FINAL_STATES.map(() => "?").join(", ");

export class SqliteReportRepository implements ReportRepository {
  constructor(private readonly db: Database.Database) {}

  add(r: Report): void {
    this.db
      .prepare(
        `INSERT INTO eval_reports (id, target, task_ids_json, kind, what, expected,
                                   reporter, signal, from_task, reply_thread, status,
                                   investigation_task, verdict, severity, summary,
                                   created_at, closed_at)
         VALUES (@id, @target, @tasks, @kind, @what, @expected, @reporter, @signal,
                 @fromTask, @replyThread, @status, @investigationTask, @verdict,
                 @severity, @summary, @createdAt, @closedAt)`,
      )
      .run({ ...r, tasks: JSON.stringify(r.tasks) });
  }

  get(id: string): Report | null {
    const r = this.db
      .prepare("SELECT * FROM eval_reports WHERE id = ?")
      .get(id) as ReportRow | undefined;
    return r ? toReport(r) : null;
  }

  list(filter: {
    target?: string;
    status?: ReportStatus;
    reporter?: string;
    limit?: number;
  }): Report[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM eval_reports
         WHERE (@target IS NULL OR target = @target)
           AND (@status IS NULL OR status = @status)
           AND (@reporter IS NULL OR reporter = @reporter)
         ORDER BY created_at DESC, rowid DESC LIMIT @limit`,
      )
      .all({
        target: filter.target ?? null,
        status: filter.status ?? null,
        reporter: filter.reporter ?? null,
        limit: filter.limit ?? -1,
      }) as ReportRow[];
    return rows.map(toReport);
  }

  since(target: string, since: string): Report[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM eval_reports WHERE target = ? AND created_at >= ?
         ORDER BY created_at, rowid`,
      )
      .all(target, since) as ReportRow[];
    return rows.map(toReport);
  }

  fromTask(taskId: string): Report[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM eval_reports WHERE from_task = ? ORDER BY created_at, rowid",
      )
      .all(taskId) as ReportRow[];
    return rows.map(toReport);
  }

  openInvestigation(target: string): string | null {
    const row = this.db
      .prepare(
        `SELECT r.investigation_task FROM eval_reports r
         LEFT JOIN tasks t ON t.id = r.investigation_task
         WHERE r.target = ? AND r.status = 'investigating'
           AND r.investigation_task IS NOT NULL
           AND (t.state IS NULL OR t.state NOT IN (${FINAL}))
         ORDER BY r.created_at DESC, r.rowid DESC LIMIT 1`,
      )
      .get(target, ...FINAL_STATES) as
      | { investigation_task: string }
      | undefined;
    return row?.investigation_task ?? null;
  }

  relinkStale(target: string, taskId: string): string[] {
    const ids = (
      this.db
        .prepare(
          `SELECT r.id FROM eval_reports r
           JOIN tasks t ON t.id = r.investigation_task
           WHERE r.target = ? AND r.status = 'investigating'
             AND t.state IN (${FINAL})
           ORDER BY r.created_at, r.rowid`,
        )
        .all(target, ...FINAL_STATES) as { id: string }[]
    ).map((r) => r.id);
    this.setInvestigation(ids, taskId);
    return ids;
  }

  setWorkflowProblem(id: string, problem: string): void {
    this.db
      .prepare("UPDATE eval_reports SET summary = ? WHERE id = ?")
      .run(problem, id);
  }

  setInvestigation(ids: string[], taskId: string): void {
    const set = this.db.prepare(
      `UPDATE eval_reports SET status = 'investigating', investigation_task = ?
       WHERE id = ? AND status <> 'closed'`,
    );
    for (const id of ids) set.run(taskId, id);
  }

  close(id: string, close: ReportClose): string[] {
    const own = this.db
      .prepare("SELECT investigation_task FROM eval_reports WHERE id = ?")
      .get(id) as { investigation_task: string | null } | undefined;
    if (!own) return [];
    const ids = (
      this.db
        .prepare(
          `SELECT id FROM eval_reports
           WHERE status <> 'closed' AND (id = @id
             OR (@task IS NOT NULL AND investigation_task = @task))
           ORDER BY created_at, rowid`,
        )
        .all({ id, task: own.investigation_task }) as { id: string }[]
    ).map((r) => r.id);
    const set = this.db.prepare(
      `UPDATE eval_reports
       SET status = 'closed', verdict = @verdict, severity = @severity,
           summary = @summary, closed_at = @closedAt
       WHERE id = @id`,
    );
    for (const each of ids) set.run({ ...close, id: each });
    return ids;
  }

  signalSeen(signal: string, since: string): boolean {
    return (
      this.db
        .prepare(
          "SELECT 1 FROM eval_reports WHERE signal = ? AND created_at >= ? LIMIT 1",
        )
        .get(signal, since) !== undefined
    );
  }
}
