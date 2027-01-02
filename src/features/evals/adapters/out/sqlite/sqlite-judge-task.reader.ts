import type Database from "better-sqlite3";
import { JUDGE_BUDGET_USD } from "../../../domain/model/judge.ts";
import type {
  EndedJudgeTask,
  JudgeSpend,
  JudgeTaskReader,
  OpenJudgeTask,
} from "../../../ports/out/judge-task.reader.ts";

const OPEN = "('submitted', 'working', 'input-required')";

// A run that ends on its budget or an error records no cost, so a task that did
// not complete is charged its whole budget, as a sample call charges it.
const SPEND = `
SELECT
  coalesce(SUM(CASE
    WHEN state = 'completed' THEN cost_usd
    WHEN state IN ('failed', 'canceled') THEN max(cost_usd, coalesce(budget_usd, @budget))
  END), 0) AS spentUsd,
  coalesce(SUM(CASE WHEN state IN ${OPEN} THEN coalesce(budget_usd, @budget) END), 0) AS openUsd
FROM tasks WHERE requested_by = @requester AND created_at >= @since`;

export class SqliteJudgeTaskReader implements JudgeTaskReader {
  constructor(private readonly db: Database.Database) {}

  spend(requester: string, since: string): JudgeSpend {
    return this.db
      .prepare(SPEND)
      .get({ requester, since, budget: JUDGE_BUDGET_USD }) as JudgeSpend;
  }

  openTask(agent: string, input: string): OpenJudgeTask | null {
    const row = this.db
      .prepare(
        `SELECT id, requested_by AS requestedBy FROM tasks
         WHERE agent = ? AND input = ? AND state IN ${OPEN}
         ORDER BY created_at DESC, rowid DESC LIMIT 1`,
      )
      .get(agent, input) as OpenJudgeTask | undefined;
    return row ?? null;
  }

  endedTask(
    agent: string,
    input: string,
    since: string,
  ): EndedJudgeTask | null {
    const row = this.db
      .prepare(
        `SELECT id, requested_by AS requestedBy, updated_at AS endedAt FROM tasks
         WHERE agent = ? AND input = ? AND created_at >= ? AND state NOT IN ${OPEN}
         ORDER BY created_at DESC, rowid DESC LIMIT 1`,
      )
      .get(agent, input, since) as EndedJudgeTask | undefined;
    return row ?? null;
  }
}
