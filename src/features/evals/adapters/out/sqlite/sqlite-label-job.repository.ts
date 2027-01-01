import type Database from "better-sqlite3";
import type { LabelEvidence } from "../../../domain/model/label.ts";
import type {
  LabelJob,
  LabellingSettings,
} from "../../../domain/model/label-job.ts";
import type { LabelJobRepository } from "../../../ports/out/label-job.repository.ts";

type JobRow = {
  id: string;
  task_id: string;
  rubric: string;
  rubric_sha: string;
  attempt: number;
  label_task_id: string;
  state: LabelJob["state"];
  verdict: LabelJob["verdict"];
  rationale: string | null;
  evidence: string | null;
  error: string | null;
  model: string | null;
  created_at: string;
  ended_at: string | null;
};

type SettingsRow = {
  enabled: number;
  max_running: number;
  daily_usd: number;
  task_usd: number;
};

const toJob = (r: JobRow): LabelJob => ({
  id: r.id,
  taskId: r.task_id,
  rubric: r.rubric,
  rubricSha: r.rubric_sha,
  attempt: r.attempt,
  labelTaskId: r.label_task_id,
  state: r.state,
  verdict: r.verdict,
  rationale: r.rationale,
  evidence: r.evidence ? (JSON.parse(r.evidence) as LabelEvidence[]) : [],
  error: r.error,
  model: r.model,
  createdAt: r.created_at,
  endedAt: r.ended_at,
});

const toSettings = (r: SettingsRow): LabellingSettings => ({
  enabled: r.enabled === 1,
  maxRunning: r.max_running,
  dailyUsd: r.daily_usd,
  taskUsd: r.task_usd,
});

export class SqliteLabelJobRepository implements LabelJobRepository {
  constructor(private readonly db: Database.Database) {}

  settings(): LabellingSettings {
    return toSettings(
      this.db
        .prepare(
          "SELECT enabled, max_running, daily_usd, task_usd FROM eval_labelling WHERE id = 1",
        )
        .get() as SettingsRow,
    );
  }

  setSettings(patch: Partial<LabellingSettings>): LabellingSettings {
    this.db
      .prepare(
        `UPDATE eval_labelling SET
           enabled = coalesce(@enabled, enabled),
           max_running = coalesce(@maxRunning, max_running),
           daily_usd = coalesce(@dailyUsd, daily_usd),
           task_usd = coalesce(@taskUsd, task_usd)
         WHERE id = 1`,
      )
      .run({
        enabled: patch.enabled === undefined ? null : patch.enabled ? 1 : 0,
        maxRunning: patch.maxRunning ?? null,
        dailyUsd: patch.dailyUsd ?? null,
        taskUsd: patch.taskUsd ?? null,
      });
    return this.settings();
  }

  list(): LabelJob[] {
    return (
      this.db
        .prepare("SELECT * FROM eval_label_jobs ORDER BY created_at, rowid")
        .all() as JobRow[]
    ).map(toJob);
  }

  insert(j: LabelJob): void {
    this.db
      .prepare(
        `INSERT INTO eval_label_jobs (id, task_id, rubric, rubric_sha, attempt, label_task_id,
           state, verdict, rationale, evidence, error, model, created_at, ended_at)
         VALUES (@id, @taskId, @rubric, @rubricSha, @attempt, @labelTaskId,
           @state, @verdict, @rationale, @evidence, @error, @model, @createdAt, @endedAt)`,
      )
      .run({ ...j, evidence: JSON.stringify(j.evidence) });
  }

  update(id: string, patch: Parameters<LabelJobRepository["update"]>[1]): void {
    const has = (k: keyof typeof patch): number => (k in patch ? 1 : 0);
    this.db
      .prepare(
        `UPDATE eval_label_jobs SET
           state = CASE WHEN @hasState THEN @state ELSE state END,
           verdict = CASE WHEN @hasVerdict THEN @verdict ELSE verdict END,
           rationale = CASE WHEN @hasRationale THEN @rationale ELSE rationale END,
           evidence = CASE WHEN @hasEvidence THEN @evidence ELSE evidence END,
           error = CASE WHEN @hasError THEN @error ELSE error END,
           model = CASE WHEN @hasModel THEN @model ELSE model END,
           ended_at = CASE WHEN @hasEndedAt THEN @endedAt ELSE ended_at END
         WHERE id = @id`,
      )
      .run({
        id,
        hasState: has("state"),
        state: patch.state ?? null,
        hasVerdict: has("verdict"),
        verdict: patch.verdict ?? null,
        hasRationale: has("rationale"),
        rationale: patch.rationale ?? null,
        hasEvidence: has("evidence"),
        evidence: patch.evidence ? JSON.stringify(patch.evidence) : null,
        hasError: has("error"),
        error: patch.error ?? null,
        hasModel: has("model"),
        model: patch.model ?? null,
        hasEndedAt: has("endedAt"),
        endedAt: patch.endedAt ?? null,
      });
  }

  byTask(labelTaskId: string): LabelJob | null {
    const row = this.db
      .prepare("SELECT * FROM eval_label_jobs WHERE label_task_id = ?")
      .get(labelTaskId) as JobRow | undefined;
    return row ? toJob(row) : null;
  }

  spend(sinceIso: string): number {
    // A task that failed or was canceled may have recorded no cost, so it
    // counts its budget at least (ADR 0185).
    const row = this.db
      .prepare(
        `SELECT coalesce(SUM(CASE WHEN state IN ('failed', 'canceled')
                  THEN max(cost_usd, coalesce(budget_usd, 0))
                  ELSE cost_usd END), 0) AS spent FROM tasks
         WHERE requested_by = 'evals:label' AND created_at >= ?`,
      )
      .get(sinceIso) as { spent: number };
    return row.spent;
  }
}
