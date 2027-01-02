import type Database from "better-sqlite3";
import type { EvalResult } from "../../../domain/model/eval-result.ts";
import type { EvalRun, EvalRunWait } from "../../../domain/model/eval-run.ts";
import type { EvalRunRepository } from "../../../ports/out/eval-run.repository.ts";
import { type ResultRow, toResult } from "./eval-sql.ts";

type RunRow = {
  id: string;
  target: string;
  suite: string;
  kind: "regression" | "capability";
  git_sha: string | null;
  dirty: number;
  trials: number;
  status: string;
  cost_usd: number;
  created_by: string;
  started_at: string;
  ended_at: string | null;
  pid: number | null;
  host: string | null;
  conclusions: string | null;
  ref: string | null;
  tree: string | null;
};

const toRun = (r: RunRow): EvalRun => ({
  id: r.id,
  target: r.target,
  suite: r.suite,
  kind: r.kind,
  gitSha: r.git_sha,
  dirty: r.dirty === 1,
  trials: r.trials,
  status: r.status,
  costUsd: r.cost_usd,
  createdBy: r.created_by,
  startedAt: r.started_at,
  endedAt: r.ended_at,
  pid: r.pid,
  host: r.host,
  ...(r.conclusions !== null && { conclusions: r.conclusions }),
  ...(r.ref !== null && { ref: r.ref }),
  ...(r.tree !== null && { tree: r.tree }),
});

export class SqliteEvalRunRepository implements EvalRunRepository {
  constructor(private readonly db: Database.Database) {}

  create(r: EvalRun): void {
    this.db
      .prepare(
        `INSERT INTO eval_runs (id, target, suite, kind, git_sha, dirty, trials, status,
                                cost_usd, created_by, started_at, ended_at, pid, host,
                                ref, tree)
         VALUES (@id, @target, @suite, @kind, @gitSha, @dirty, @trials, @status,
                 @costUsd, @createdBy, @startedAt, @endedAt, @pid, @host,
                 @ref, @tree)`,
      )
      .run({
        ...r,
        dirty: r.dirty ? 1 : 0,
        ref: r.ref ?? null,
        tree: r.tree ?? null,
      });
  }

  finish(
    id: string,
    end: { status: string; costUsd: number; endedAt: string },
  ): void {
    this.db
      .prepare(
        `UPDATE eval_runs SET status = @status, cost_usd = @costUsd, ended_at = @endedAt
         WHERE id = @id`,
      )
      .run({ id, ...end });
  }

  running(): EvalRun[] {
    return (
      this.db
        .prepare(
          "SELECT * FROM eval_runs WHERE status = 'running' ORDER BY started_at, rowid",
        )
        .all() as RunRow[]
    ).map(toRun);
  }

  interrupt(id: string, endedAt: string): void {
    this.db
      .prepare(
        "UPDATE eval_runs SET status = 'interrupted', ended_at = ? WHERE id = ? AND status = 'running'",
      )
      .run(endedAt, id);
  }

  get(id: string): EvalRun | null {
    const r = this.db.prepare("SELECT * FROM eval_runs WHERE id = ?").get(id) as
      | RunRow
      | undefined;
    return r ? toRun(r) : null;
  }

  addWait(wait: EvalRunWait): void {
    this.db
      .prepare(
        "INSERT INTO eval_run_waits (run_id, thread, agent) VALUES (@runId, @thread, @agent)",
      )
      .run(wait);
  }

  takeWait(runId: string): EvalRunWait | null {
    return (
      (this.db
        .prepare(
          "DELETE FROM eval_run_waits WHERE run_id = ? RETURNING run_id AS runId, thread, agent",
        )
        .get(runId) as EvalRunWait | undefined) ?? null
    );
  }

  waits(thread?: string): EvalRunWait[] {
    return this.db
      .prepare(
        `SELECT run_id AS runId, thread, agent FROM eval_run_waits
         WHERE @thread IS NULL OR thread = @thread ORDER BY rowid`,
      )
      .all({ thread: thread ?? null }) as EvalRunWait[];
  }

  list(target?: string): EvalRun[] {
    return (
      this.db
        .prepare(
          `SELECT * FROM eval_runs WHERE @target IS NULL OR target = @target
           ORDER BY started_at DESC, rowid DESC`,
        )
        .all({ target: target ?? null }) as RunRow[]
    ).map(toRun);
  }

  addResult(r: EvalResult): void {
    this.db
      .prepare(
        `INSERT INTO eval_results (id, run_id, case_id, trial, task_id, dimension,
                                   verdict, value, grader, reason, created_at,
                                   judge_model, result_hash)
         VALUES (@id, @runId, @caseId, @trial, @taskId, @dimension,
                 @verdict, @value, @grader, @reason, @createdAt,
                 @judgeModel, @resultHash)`,
      )
      .run(r);
  }

  results(runId: string): EvalResult[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM eval_results WHERE run_id = ?
         ORDER BY case_id, trial, rowid`,
      )
      .all(runId) as ResultRow[];
    return rows.map(toResult);
  }

  setConclusions(runId: string, text: string): void {
    this.db
      .prepare("UPDATE eval_runs SET conclusions = ? WHERE id = ?")
      .run(text, runId);
  }

  costs(since?: string): { startedAt: string; costUsd: number }[] {
    const rows = this.db
      .prepare(
        `SELECT started_at, cost_usd FROM eval_runs
         WHERE @since IS NULL OR started_at >= @since
         ORDER BY started_at, rowid`,
      )
      .all({ since: since ?? null }) as {
      started_at: string;
      cost_usd: number;
    }[];
    return rows.map((r) => ({ startedAt: r.started_at, costUsd: r.cost_usd }));
  }
}
