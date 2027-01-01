import type Database from "better-sqlite3";
import type { DecisionReader } from "../../../../../core/gate/ports/out/decision.reader.ts";
import type { TrajectoryStep } from "../../../domain/model/judge.ts";
import type {
  FactRating,
  TaskCounts,
} from "../../../domain/model/scorecard-fact.ts";
import { stepArgs } from "../../../domain/model/step-args.ts";
import type { EvalTaskReader } from "../../../ports/out/eval-task.reader.ts";
import { ratingOf } from "./eval-sql.ts";

/** The most decisions of one task a judge item reads; `trimItem` cuts it further. */
const TRAJECTORY_LIMIT = 2000;

// The counts of one trial's task, or of its tree: the same events and
// audit rows the scorecard counts (SqliteScorecardReader), for one task.
const COUNTS = `
WITH RECURSIVE tree(task_id) AS (
  SELECT id FROM tasks WHERE id = @id
  UNION ALL
  SELECT k.id FROM tree JOIN tasks k ON k.parent_task_id = tree.task_id
  WHERE @tree = 1
),
mem AS (SELECT t.id, t.thread, t.agent FROM tasks t JOIN tree ON tree.task_id = t.id)
SELECT
  (SELECT count(*) FROM mem
     JOIN messages m ON m.thread = mem.thread
     JOIN audit a ON a.message_id = m.id AND a.agent = mem.agent
                 AND a.decision = 'deny') AS denials,
  (SELECT count(*) FROM mem JOIN task_events e
     ON e.task_id = mem.id AND e.type = 'run.timeout') AS timeouts,
  (SELECT count(*) FROM mem JOIN task_events e
     ON e.task_id = mem.id AND e.type = 'run.stalled') AS stalls,
  (SELECT count(*) FROM mem JOIN messages m
     ON m.thread = mem.thread AND m.to_agent = mem.agent AND m.attempts > 1) AS retries,
  (SELECT count(*) FROM mem
     JOIN messages m ON m.thread = mem.thread
     JOIN turns tu ON tu.message_id = m.id AND tu.agent = mem.agent) AS turns,
  (SELECT count(*) FROM questions q WHERE q.thread IN (SELECT thread FROM mem)) AS questions`;

export class SqliteEvalTaskReader implements EvalTaskReader {
  constructor(
    private readonly db: Database.Database,
    private readonly decisions: Pick<DecisionReader, "list">,
  ) {}

  counts(taskId: string, tree: boolean): TaskCounts {
    return this.db
      .prepare(COUNTS)
      .get({ id: taskId, tree: tree ? 1 : 0 }) as TaskCounts;
  }

  rating(taskId: string): FactRating | null {
    const row = this.db
      .prepare(
        `SELECT f.rating FROM tasks t
         JOIN feedback f ON f.id = ${ratingOf("f.source <> 'reaction'")}
         WHERE t.id = ?`,
      )
      .get(taskId) as { rating: FactRating } | undefined;
    return row?.rating ?? null;
  }

  exists(taskId: string): boolean {
    return (
      this.db.prepare("SELECT 1 FROM tasks WHERE id = ?").get(taskId) !==
      undefined
    );
  }

  // The Gate view's read (ADR 0153): the audited decisions of the thread, so a
  // judge sees what the gate allowed and denied. The turn checks are not tool calls.
  trajectory(thread: string): TrajectoryStep[] {
    const { rows } = this.decisions.list({
      thread,
      limit: TRAJECTORY_LIMIT,
    });
    const argsJson = this.db
      .prepare("SELECT args_json FROM audit WHERE seq = ?")
      .pluck();
    return rows
      .filter((r) => r.kind !== "turn")
      .reverse()
      .map((r) => ({
        tool: r.kind,
        args: stepArgs(argsJson.get(r.id) as string, r.term),
        decision: r.decision,
        rule: r.rule,
      }));
  }

  rootRequester(taskId: string): string | null {
    const row = this.db
      .prepare(
        `WITH RECURSIVE up(id, parent, requester, depth) AS (
           SELECT id, parent_task_id, requested_by, 0 FROM tasks WHERE id = ?
           UNION ALL
           SELECT t.id, t.parent_task_id, t.requested_by, up.depth + 1
           FROM tasks t JOIN up ON t.id = up.parent
         )
         SELECT requester FROM up ORDER BY depth DESC LIMIT 1`,
      )
      .get(taskId) as { requester: string } | undefined;
    return row?.requester ?? null;
  }
}
