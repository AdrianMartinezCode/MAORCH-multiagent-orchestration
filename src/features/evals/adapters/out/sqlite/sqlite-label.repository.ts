import type Database from "better-sqlite3";
import { isHumanLabel } from "../../../domain/model/calibration.ts";
import { splitOf } from "../../../domain/model/judge.ts";
import type { Label, ResolvedLabel } from "../../../domain/model/label.ts";
import type { LabelRepository } from "../../../ports/out/label.repository.ts";
import { ratingOf } from "./eval-sql.ts";

type LabelRow = {
  task_id: string;
  rubric: string;
  verdict: "pass" | "fail";
  by: string;
  at: string;
  rubric_sha: string | null;
  model: string | null;
};

export class SqliteLabelRepository implements LabelRepository {
  constructor(private readonly db: Database.Database) {}

  add(l: Label): void {
    this.db
      .prepare(
        `INSERT INTO eval_labels (id, task_id, rubric, verdict, by, split, at, rubric_sha, model)
         VALUES (@id, @taskId, @rubric, @verdict, @by, @split, @at, @rubricSha, @model)
         ON CONFLICT (task_id, rubric, by) DO UPDATE
           SET verdict = excluded.verdict, split = excluded.split, at = excluded.at,
               rubric_sha = excluded.rubric_sha, model = excluded.model`,
      )
      .run({ ...l, rubricSha: l.rubricSha ?? null, model: l.model ?? null });
  }

  list(rubric?: string): ResolvedLabel[] {
    const rows = this.db
      .prepare(
        `SELECT task_id, rubric, verdict, by, at, rubric_sha, model FROM eval_labels
         WHERE @rubric IS NULL OR rubric = @rubric ORDER BY at, rowid`,
      )
      .all({ rubric: rubric ?? null }) as LabelRow[];
    // Rows come oldest first, so a later one replaces an earlier one unless
    // the earlier one is the human's.
    const resolved = new Map<string, LabelRow>();
    for (const r of rows) {
      const key = `${r.task_id}\0${r.rubric}`;
      if (resolved.get(key)?.by !== "human") resolved.set(key, r);
    }
    const out: ResolvedLabel[] = [...resolved.values()].map((r) => ({
      taskId: r.task_id,
      rubric: r.rubric,
      verdict: r.verdict,
      by: r.by,
      split: splitOf(r.task_id),
      at: r.at,
      ...(r.rubric_sha ? { rubricSha: r.rubric_sha } : {}),
      ...(r.model ? { model: r.model } : {}),
    }));
    if (rubric === undefined || rubric === "overall") {
      const rated = this.db
        .prepare(
          `SELECT t.id AS task_id, f.rating, f.given_by, f.updated_at
           FROM tasks t JOIN feedback f ON f.id = ${ratingOf("f.source = 'user'")}
           WHERE f.rating IN ('good', 'bad')
           ORDER BY f.updated_at, f.rowid`,
        )
        .all() as {
        task_id: string;
        rating: "good" | "bad";
        given_by: string;
        updated_at: string;
      }[];
      const written = new Map(
        out.filter((l) => l.rubric === "overall").map((l) => [l.taskId, l]),
      );
      for (const r of rated) {
        const rating: ResolvedLabel = {
          taskId: r.task_id,
          rubric: "overall",
          verdict: r.rating === "good" ? "pass" : "fail",
          by: `feedback:${r.given_by}`,
          split: splitOf(r.task_id),
          at: r.updated_at,
        };
        const label = written.get(r.task_id);
        if (!label) out.push(rating);
        else if (!isHumanLabel(label.by))
          out[out.indexOf(label)] = { ...label, rating };
      }
    }
    return out;
  }
}
