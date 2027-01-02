// The `reaction_reads` table (ADR 0172).
import type Database from "better-sqlite3";
import { now } from "../../../../../adapters/out/sqlite/rows.ts";
import type { ReadResult } from "../../../domain/model/feedback.ts";
import type { ReactionReadRepository } from "../../../ports/out/reaction-read.repository.ts";

export class SqliteReactionReadRepository implements ReactionReadRepository {
  constructor(private readonly db: Database.Database) {}

  claim(
    key: string,
    session: string,
    taskId: string | null,
    at: string = now(),
  ): boolean {
    const r = this.db
      .prepare(
        `INSERT OR IGNORE INTO reaction_reads (key, session, task_id, created_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run(key, session, taskId, at);
    return r.changes === 1;
  }

  finish(key: string, result: ReadResult): void {
    this.db
      .prepare(
        `UPDATE reaction_reads SET task_id = COALESCE(?, task_id), rating = ?,
           cost_usd = ?, outcome = ? WHERE key = ?`,
      )
      .run(
        result.taskId ?? null,
        result.rating,
        result.costUsd,
        result.outcome,
        key,
      );
  }

  callsToday(dayUtc: string): number {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS n FROM reaction_reads
         WHERE substr(created_at, 1, 10) = ? AND (outcome IS NULL OR outcome <> 'no_candidate')`,
      )
      .get(dayUtc) as { n: number };
    return row.n;
  }
}
