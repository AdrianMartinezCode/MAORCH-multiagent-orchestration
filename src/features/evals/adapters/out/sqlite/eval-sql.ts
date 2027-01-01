// The SQL fragments and row shapes that more than one evals query or class
// reads (ADR 0162 §2). Same shape as the metrics roll-up
// (src/adapters/out/sqlite/queries/metrics-facts.ts): `turns t JOIN messages m`
// and `@since IS NULL OR ...` filters.
import type { EvalResult } from "../../../domain/model/eval-result.ts";

// The tasks of eval trials: those requested by an eval run, which is there
// while the trial is still running, and everything below them. A trial that
// ended is also named by `eval_results`, except the rows the weekly sample
// writes for real tasks (case `real`): a judged real task is still scored.
export const EVAL_TASKS = `
  eval_tasks(id) AS (
    SELECT id FROM tasks WHERE requested_by LIKE 'evals:%'
    UNION
    SELECT task_id FROM eval_results WHERE case_id <> 'real'
    UNION
    SELECT k.id FROM eval_tasks e JOIN tasks k ON k.parent_task_id = e.id
  )`;

// The scored tasks. An agent's are the tasks it was given. A team's are the
// roots of its trees: tasks of the team whose parent has no task or belongs to
// another team. A task of an eval trial is not scored.
export const ROOTS = `
  roots(id) AS (
    SELECT t.id FROM tasks t
    WHERE (@since IS NULL OR t.created_at >= @since)
      AND t.id NOT IN (SELECT id FROM eval_tasks)
      AND CASE WHEN @team = 1
            THEN t.team = @id
                 AND NOT EXISTS (SELECT 1 FROM tasks p
                                 WHERE p.id = t.parent_task_id AND p.team IS t.team)
            ELSE t.agent = @id
          END
  )`;

// Each root with its descendants and their depth.
export const TREE = `
  tree(unit, task_id, depth) AS (
    SELECT id, id, 0 FROM roots
    UNION ALL
    SELECT tree.unit, k.id, tree.depth + 1
    FROM tree JOIN tasks k ON k.parent_task_id = tree.task_id
  )`;

// The tasks a unit's policy and effort are counted over: the task itself for
// an agent, the whole tree for a team.
export const MEMBERS = `
  mem(unit, task_id) AS (
    SELECT unit, task_id FROM tree WHERE @team = 1 OR task_id = unit
  )`;

// Per root: tree size, depths and distinct agents.
export const SHAPE = `
  shape(unit, size, depth_sum, max_depth, agents) AS (
    SELECT tree.unit, count(*), sum(tree.depth), max(tree.depth), count(DISTINCT k.agent)
    FROM tree JOIN tasks k ON k.id = tree.task_id GROUP BY tree.unit
  )`;

// The verdict about a maker task's own work, on the first try. Within one parent,
// a checker (a verifier or reviewer task, not failed or canceled) is about at most
// one maker task (any other sibling) created before it: the latest one whose branch
// its input names; none when the input names only some other task's branch; else
// the nearest one. A task counts when no checker was about the same agent's earlier
// work there, and its verdict is the earliest checker's. All siblings are read, not
// only those in the window, so an earlier check still marks rework. Teams do not
// use it.
export const CHECKS = `
  parents(id) AS (
    SELECT DISTINCT t.parent_task_id FROM roots r JOIN tasks t ON t.id = r.id
    WHERE @team = 0 AND t.parent_task_id IS NOT NULL
  ),
  about(check_id, task_id, created_at, ord) AS MATERIALIZED (
    SELECT s.id,
           coalesce(
             (SELECT m.id FROM tasks m
              WHERE m.parent_task_id = s.parent_task_id
                AND m.agent NOT IN ('verifier', 'reviewer')
                AND (m.created_at, m.rowid) < (s.created_at, s.rowid)
                AND instr(s.input, 'agent/' || m.agent || '@task@' || m.id) > 0
              ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1),
             (SELECT m.id FROM tasks m
              WHERE m.parent_task_id = s.parent_task_id
                AND m.agent NOT IN ('verifier', 'reviewer')
                AND (m.created_at, m.rowid) < (s.created_at, s.rowid)
                AND s.input NOT LIKE '%agent/%@task@%'
              ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1)),
           s.created_at, s.rowid
    -- CROSS JOIN keeps parents outermost, so siblings come from tasks_parent.
    FROM parents CROSS JOIN tasks s ON s.parent_task_id = parents.id
    WHERE s.agent IN ('verifier', 'reviewer')
      AND s.state NOT IN ('failed', 'canceled')
  ),
  checks(task_id, check_id) AS (
    SELECT t.id,
           (SELECT ab.check_id FROM about ab WHERE ab.task_id = t.id
            ORDER BY ab.created_at, ab.ord LIMIT 1)
    FROM roots r JOIN tasks t ON t.id = r.id
    WHERE @team = 0 AND t.parent_task_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM about ab JOIN tasks m ON m.id = ab.task_id
                      WHERE m.parent_task_id = t.parent_task_id AND m.agent = t.agent
                        AND (ab.created_at, ab.ord) < (t.created_at, t.rowid))
  )`;

// A task's rating, the one the scorecard reads (ScorecardReader.facts): the
// requester's, else the latest, among the feedback rows `where` keeps. `t` is
// the task; the row is the feedback chosen for it.
export const ratingOf = (where: string) => `
  (SELECT f.id FROM feedback f WHERE f.task_id = t.id AND ${where}
   ORDER BY (f.given_by = t.requested_by) DESC, f.updated_at DESC, f.rowid DESC
   LIMIT 1)`;

export type ResultRow = {
  id: string;
  run_id: string | null;
  case_id: string;
  trial: number;
  task_id: string;
  dimension: string;
  verdict: "pass" | "fail" | "unknown";
  value: number | null;
  grader: string;
  reason: string | null;
  created_at: string;
  judge_model: string | null;
  result_hash: string | null;
};

export const toResult = (r: ResultRow): EvalResult => ({
  id: r.id,
  runId: r.run_id,
  caseId: r.case_id,
  trial: r.trial,
  taskId: r.task_id,
  dimension: r.dimension,
  verdict: r.verdict,
  value: r.value,
  grader: r.grader,
  reason: r.reason,
  createdAt: r.created_at,
  judgeModel: r.judge_model,
  resultHash: r.result_hash,
});
