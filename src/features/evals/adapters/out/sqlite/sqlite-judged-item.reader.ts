import type Database from "better-sqlite3";
import {
  namesTeam,
  TEAM_PREFIX,
} from "../../../../../core/agent/domain/model/team-address.ts";
import type {
  EvalResult,
  RealJudgeRow,
} from "../../../domain/model/eval-result.ts";
import type {
  JudgedItem,
  SampleCandidate,
} from "../../../domain/model/judged-item.ts";
import type { JudgedItemReader } from "../../../ports/out/judged-item.reader.ts";
import { type ResultRow, toResult } from "./eval-sql.ts";

type JudgeRow = {
  task_id: string;
  agent: string;
  grader: string;
  verdict: "pass" | "fail" | "unknown";
  reason: string | null;
  created_at: string;
  judge_model: string | null;
};

export class SqliteJudgedItemReader implements JudgedItemReader {
  constructor(private readonly db: Database.Database) {}

  cachedVerdict(
    grader: string,
    taskId: string,
    judgeModel: string,
    resultHash: string,
  ): EvalResult | null {
    const row = this.db
      .prepare(
        `SELECT * FROM eval_results
         WHERE task_id = @taskId AND grader = @grader AND judge_model = @judgeModel
           AND result_hash = @resultHash AND verdict IN ('pass', 'fail')
         ORDER BY created_at DESC, rowid DESC LIMIT 1`,
      )
      .get({ grader, taskId, judgeModel, resultHash }) as ResultRow | undefined;
    return row ? toResult(row) : null;
  }

  candidates(since: string, target?: string): SampleCandidate[] {
    const team = target !== undefined && namesTeam(target);
    const rows = this.db
      .prepare(
        `SELECT t.id, t.agent, t.team, t.created_at, t.requested_by, t.result,
                EXISTS (SELECT 1 FROM feedback f WHERE f.task_id = t.id) AS rated
         FROM tasks t
         WHERE t.state = 'completed' AND t.created_at >= @since
           AND t.requested_by NOT LIKE 'evals:%' AND t.agent <> 'eval-judge'
           AND (@target IS NULL
                OR (CASE WHEN @team = 1 THEN t.team = @id ELSE t.agent = @id END))
         ORDER BY t.created_at, t.rowid`,
      )
      .all({
        since,
        target: target ?? null,
        team: team ? 1 : 0,
        id: team ? target?.slice(TEAM_PREFIX.length) : (target ?? null),
      }) as {
      id: string;
      agent: string;
      team: string | null;
      created_at: string;
      requested_by: string;
      result: string | null;
      rated: number;
    }[];
    return rows.map((r) => ({
      id: r.id,
      agent: r.agent,
      team: r.team,
      createdAt: r.created_at,
      requestedBy: r.requested_by,
      result: r.result,
      rated: r.rated === 1,
    }));
  }

  realRows(): RealJudgeRow[] {
    return this.db
      .prepare(
        `SELECT task_id AS taskId, dimension, grader, verdict, reason,
                created_at AS createdAt FROM eval_results
         WHERE run_id IS NULL AND grader LIKE 'judge:%'
         ORDER BY created_at, rowid`,
      )
      .all() as RealJudgeRow[];
  }

  items(filter: { rubric?: string; taskId?: string }): JudgedItem[] {
    const rows = this.db
      .prepare(
        `SELECT r.task_id, coalesce(t.agent, '') AS agent, r.grader, r.verdict,
                r.reason, r.created_at, r.judge_model
         FROM eval_results r LEFT JOIN tasks t ON t.id = r.task_id
         WHERE r.grader LIKE 'judge:%' AND r.task_id <> ''
           AND (@taskId IS NULL OR r.task_id = @taskId)
         ORDER BY r.created_at, r.rowid`,
      )
      .all({ taskId: filter.taskId ?? null }) as JudgeRow[];
    // A later row replaces an earlier one of the same task, rubric version and model.
    const latest = new Map<string, JudgedItem>();
    for (const r of rows) {
      const grader = r.grader.slice("judge:".length);
      const at = grader.lastIndexOf("@");
      const rubric = at < 0 ? grader : grader.slice(0, at);
      if (filter.rubric !== undefined && rubric !== filter.rubric) continue;
      const item: JudgedItem = {
        taskId: r.task_id,
        agent: r.agent,
        rubric,
        rubricSha: at < 0 ? "" : grader.slice(at + 1),
        judgeModel: r.judge_model ?? "",
        verdict: r.verdict,
        reason: r.reason,
        at: r.created_at,
      };
      latest.set(
        [item.taskId, rubric, item.rubricSha, item.judgeModel].join("\0"),
        item,
      );
    }
    return [...latest.values()].sort((a, b) => a.at.localeCompare(b.at));
  }
}
