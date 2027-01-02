// The facts a scorecard counts (ADR 0162 §2), read from the core tables and
// `eval_results`. What the numbers mean is decided in domain/model/scorecard.ts; this
// file only selects and counts.
import type Database from "better-sqlite3";
import type { TaskState } from "../../../../../core/task/domain/model/task-state.ts";
import type {
  FactRating,
  SampledGrade,
  ScorecardFact,
  ScorecardScope,
} from "../../../domain/model/scorecard-fact.ts";
import type { ScorecardReader } from "../../../ports/out/scorecard.reader.ts";
import { CHECKS, EVAL_TASKS, MEMBERS, ROOTS, SHAPE, TREE } from "./eval-sql.ts";

// A count over the unit's member tasks, from `FROM mem` joined to its task `mt`.
const OVER_MEMBERS = (select: string, join: string) =>
  `(SELECT ${select} FROM mem JOIN tasks mt ON mt.id = mem.task_id ${join} WHERE mem.unit = u.id)`;

const EVENTS = (type: string) =>
  OVER_MEMBERS(
    "count(*)",
    `JOIN task_events e ON e.task_id = mt.id AND e.type = '${type}'`,
  );

const TURNS = `JOIN messages m ON m.thread = mt.thread
               JOIN turns tu ON tu.message_id = m.id AND tu.agent = mt.agent`;

// Every tool call of a turn is a turn_steps row; turns.tool_calls_json holds only
// the bus calls. One correlated count per turn, so the turn rows are not fanned out.
const TOOL_CALLS = `coalesce(sum((SELECT count(*) FROM turn_steps st
                                   WHERE st.message_id = tu.message_id
                                     AND st.kind = 'tool_call')), 0)`;

// The eval tasks a caller already listed with `evalTaskIds`, as a JSON array.
const GIVEN_EVAL_TASKS = `
  eval_tasks(id) AS (SELECT value FROM json_each(@evalTasks))`;

const factsSql = (evalTasks: string) => `
WITH RECURSIVE ${evalTasks}, ${ROOTS}, ${TREE}, ${MEMBERS}, ${SHAPE}, ${CHECKS}
SELECT u.id, u.agent, u.state, u.created_at, u.updated_at, u.cost_usd,
       (SELECT f.rating FROM feedback f WHERE f.task_id = u.id
          AND f.source <> 'reaction'
        ORDER BY (f.given_by = u.requested_by) DESC, f.updated_at DESC, f.rowid DESC
        LIMIT 1) AS rating,
       (SELECT f.rating FROM feedback f WHERE f.task_id = u.id
          AND f.source = 'reaction'
          AND NOT EXISTS (SELECT 1 FROM feedback e WHERE e.task_id = u.id
                          AND e.source <> 'reaction')
        ORDER BY f.updated_at DESC, f.rowid DESC
        LIMIT 1) AS auto_rating,
       c.state AS check_state, c.result AS check_result,
       ck.check_id IS NOT NULL AND c.id IS NOT NULL AS checked,
       wa.task_id IS NOT NULL AS check_step, wa.outcome AS check_outcome,
       ${OVER_MEMBERS(
         "count(*)",
         `JOIN messages m ON m.thread = mt.thread
          JOIN audit a ON a.message_id = m.id AND a.agent = mt.agent AND a.decision = 'deny'`,
       )} AS denials,
       ${EVENTS("run.timeout")} AS timeouts,
       ${EVENTS("run.stalled")} AS stalls,
       ${OVER_MEMBERS(
         "count(*)",
         "JOIN messages m ON m.thread = mt.thread AND m.to_agent = mt.agent AND m.attempts > 1",
       )} AS retries,
       ${OVER_MEMBERS("count(*)", TURNS)} AS turns,
       ${OVER_MEMBERS(TOOL_CALLS, TURNS)} AS tool_calls,
       sh.size AS tree_size, sh.depth_sum, sh.max_depth, sh.size - sh.agents AS rework,
       (SELECT count(*) FROM questions q WHERE q.thread IN
         (SELECT k.thread FROM tree JOIN tasks k ON k.id = tree.task_id
          WHERE tree.unit = u.id)) AS questions,
       (SELECT count(*) FROM approvals p WHERE p.thread IN
         (SELECT k.thread FROM tree JOIN tasks k ON k.id = tree.task_id
          WHERE tree.unit = u.id)) AS approvals
FROM tasks u
JOIN roots r ON r.id = u.id
JOIN shape sh ON sh.unit = u.id
LEFT JOIN checks ck ON ck.task_id = u.id
LEFT JOIN tasks c ON c.id = ck.check_id AND c.state = 'completed'
-- A checker that is a step of a run; one attempt at most has a task.
LEFT JOIN workflow_run_attempts wa ON wa.task_id = c.id
ORDER BY u.created_at, u.rowid`;

// Exported so a test can read its query plan.
export const SCORECARD_FACTS_SQL = factsSql(EVAL_TASKS);
const FACTS_GIVEN_EVAL_TASKS_SQL = factsSql(GIVEN_EVAL_TASKS);

type Row = {
  id: string;
  agent: string;
  state: TaskState;
  created_at: string;
  updated_at: string;
  cost_usd: number;
  rating: FactRating | null;
  auto_rating: FactRating | null;
  check_state: string | null;
  check_result: string | null;
  checked: number;
  check_step: number;
  check_outcome: string | null;
  denials: number;
  timeouts: number;
  stalls: number;
  retries: number;
  turns: number;
  tool_calls: number;
  tree_size: number;
  depth_sum: number;
  max_depth: number;
  rework: number;
  questions: number;
  approvals: number;
};

export class SqliteScorecardReader implements ScorecardReader {
  constructor(private readonly db: Database.Database) {}

  evalTaskIds(): string[] {
    return this.db
      .prepare(`WITH RECURSIVE ${EVAL_TASKS} SELECT id FROM eval_tasks`)
      .pluck()
      .all() as string[];
  }

  facts(
    scope: ScorecardScope,
    since?: string,
    evalTasks?: readonly string[],
  ): ScorecardFact[] {
    const sql = evalTasks ? FACTS_GIVEN_EVAL_TASKS_SQL : SCORECARD_FACTS_SQL;
    const rows = this.db.prepare(sql).all({
      id: scope.id,
      team: scope.kind === "team" ? 1 : 0,
      since: since ?? null,
      ...(evalTasks && { evalTasks: JSON.stringify(evalTasks) }),
    }) as Row[];
    return rows.map((r) => ({
      id: r.id,
      agent: r.agent,
      state: r.state,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      costUsd: r.cost_usd,
      rating: r.rating,
      autoRating: r.auto_rating,
      check:
        r.checked === 1 && r.check_state !== null
          ? {
              state: r.check_state,
              result: r.check_result,
              ...(r.check_step === 1 && { step: { outcome: r.check_outcome } }),
            }
          : null,
      denials: r.denials,
      timeouts: r.timeouts,
      stalls: r.stalls,
      retries: r.retries,
      turns: r.turns,
      toolCalls: r.tool_calls,
      treeSize: r.tree_size,
      depthSum: r.depth_sum,
      maxDepth: r.max_depth,
      rework: r.rework,
      questions: r.questions,
      approvals: r.approvals,
    }));
  }

  sampledGrades(scope: ScorecardScope, since?: string): SampledGrade[] {
    const rows = this.db
      .prepare(
        `SELECT r.task_id, t.created_at AS task_created_at, r.dimension, r.grader,
                r.judge_model, r.verdict
         FROM eval_results r JOIN tasks t ON t.id = r.task_id
         WHERE r.run_id IS NULL AND r.grader LIKE 'judge:%'
           AND r.verdict IN ('pass', 'fail')
           AND (@since IS NULL OR t.created_at >= @since)
           AND CASE WHEN @team = 1 THEN t.team = @id ELSE t.agent = @id END
         ORDER BY r.created_at, r.rowid`,
      )
      .all({
        id: scope.id,
        team: scope.kind === "team" ? 1 : 0,
        since: since ?? null,
      }) as {
      task_id: string;
      task_created_at: string;
      dimension: string;
      grader: string;
      judge_model: string | null;
      verdict: SampledGrade["verdict"];
    }[];
    // A later row replaces an earlier one of the same task and dimension, so a
    // task judged again counts once.
    const latest = new Map<string, SampledGrade>();
    for (const r of rows) {
      latest.set([r.task_id, r.dimension].join("\0"), {
        taskId: r.task_id,
        taskCreatedAt: r.task_created_at,
        dimension: r.dimension,
        grader: r.grader,
        judgeModel: r.judge_model ?? "",
        verdict: r.verdict,
      });
    }
    return [...latest.values()];
  }
}
