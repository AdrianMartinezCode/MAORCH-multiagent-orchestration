import type Database from "better-sqlite3";
import type { JudgeWeek } from "../../../domain/model/judge-week.ts";
import type { JudgeWeekRepository } from "../../../ports/out/judge-week.repository.ts";

const WEEKS = `SELECT week, finished_at AS finishedAt, items, done, failed
  FROM eval_judge_weeks`;

export class SqliteJudgeWeekRepository implements JudgeWeekRepository {
  constructor(private readonly db: Database.Database) {}

  find(week: string): JudgeWeek | null {
    const row = this.db.prepare(`${WEEKS} WHERE week = ?`).get(week);
    return (row as JudgeWeek | undefined) ?? null;
  }

  latest(): JudgeWeek | null {
    const row = this.db.prepare(`${WEEKS} ORDER BY week DESC LIMIT 1`).get();
    return (row as JudgeWeek | undefined) ?? null;
  }

  add(week: JudgeWeek): void {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO eval_judge_weeks (week, finished_at, items, done, failed)
         VALUES (@week, @finishedAt, @items, @done, @failed)`,
      )
      .run(week);
  }
}
