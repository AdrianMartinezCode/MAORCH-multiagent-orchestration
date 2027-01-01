import type Database from "better-sqlite3";
import type { Finding } from "../../../domain/model/finding.ts";
import type { FindingRepository } from "../../../ports/out/finding.repository.ts";

type FindingRow = {
  id: string;
  task_id: string;
  target: string;
  label: string;
  note: string | null;
  by: string;
  at: string;
};

export class SqliteFindingRepository implements FindingRepository {
  constructor(private readonly db: Database.Database) {}

  add(f: Finding): void {
    this.db
      .prepare(
        `INSERT INTO eval_findings (id, task_id, target, label, note, by, at)
         VALUES (@id, @taskId, @target, @label, @note, @by, @at)`,
      )
      .run(f);
  }

  list(filter: {
    target?: string;
    label?: string;
    since?: string;
    limit?: number;
  }): Finding[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM eval_findings
         WHERE (@target IS NULL OR target = @target)
           AND (@label IS NULL OR label = @label)
           AND (@since IS NULL OR at >= @since)
         ORDER BY at DESC, rowid DESC LIMIT @limit`,
      )
      .all({
        target: filter.target ?? null,
        label: filter.label ?? null,
        since: filter.since ?? null,
        limit: filter.limit ?? -1,
      }) as FindingRow[];
    return rows.map((r) => ({
      id: r.id,
      taskId: r.task_id,
      target: r.target,
      label: r.label,
      note: r.note,
      by: r.by,
      at: r.at,
    }));
  }
}
