// The judge grader (ADR 0162 §5): one rubric on one finished task. The judge is
// a task to `eval-judge` made through the runner's `EvalTasks` port, so the
// gate, audit and trace record the call and its budget caps it. A verdict seen
// before for the same rubric version, judge model, task and result is copied
// from `eval_results` and costs nothing. Only pass and fail are reused: an
// `unknown` is the record of a failure, and the next judging tries again.
import {
  DEFAULT_JUDGE_TIMEOUT_MS,
  JUDGE_TARGET,
  type JudgeGrade,
  judgeBudget,
  judgeInput,
  noRubric,
  parseVerdict,
  resultHash,
  reusedVerdict,
} from "../domain/model/judge.ts";
import type { EvalJudge, EvalTasks } from "../ports/runner.ts";
import type { EvalsStore } from "../ports/store.ts";

export {
  DEFAULT_JUDGE_TIMEOUT_MS,
  JUDGE_BUDGET_USD,
  JUDGE_TARGET,
  type JudgeGrade,
} from "../domain/model/judge.ts";

const FINAL = ["completed", "failed", "canceled"];

export type JudgeDeps = {
  store: Pick<EvalsStore, "cachedVerdict">;
  tasks: Pick<EvalTasks, "create" | "waitFinal" | "cancel">;
  judge: EvalJudge;
  judgeTimeoutMs?: number;
};

export type JudgeRequest = {
  /** The task whose result is judged. */
  taskId: string;
  result: string | null;
  /** The rubric's name. */
  rubric: string;
  /** The dimension the grade is written under. */
  dim: string;
  /** `evals:<run>` or `evals:judge`. */
  requestedBy: string;
  /** What may still be spent, so the judge task never goes over a run's budget. */
  leftUsd?: number;
};

export async function judgeItem(
  deps: JudgeDeps,
  req: JudgeRequest,
): Promise<JudgeGrade> {
  const { judge } = deps;
  const rubric = judge.rubric(req.rubric);
  const base = { dim: req.dim, cached: false, costUsd: 0, created: false };
  if (!rubric) return noRubric(req.rubric, req.dim);
  const grader = `judge:${rubric.name}@${rubric.sha}`;
  const model = judge.model();
  const hash = resultHash(req.result);
  const keys = { ...base, grader, judgeModel: model, resultHash: hash };

  const hit = deps.store.cachedVerdict(grader, req.taskId, model, hash);
  const reused = reusedVerdict(hit);
  if (reused) return { ...keys, cached: true, ...reused };

  const budgetUsd = judgeBudget(req.leftUsd);
  if (budgetUsd <= 0) {
    return { ...keys, verdict: "unknown", reason: "run budget spent" };
  }
  // The judge gets the whole item in its input and answers in text (it has no tools).
  const built = judge.item(req.taskId, rubric.name);
  if ("error" in built) {
    return { ...keys, verdict: "unknown", reason: `item: ${built.error}` };
  }
  const made = await deps.tasks.create({
    target: JUDGE_TARGET,
    input: judgeInput(built.item),
    budgetUsd,
    requestedBy: req.requestedBy,
  });
  if ("error" in made) {
    return {
      ...keys,
      verdict: "unknown",
      reason: `judge task: ${made.error}`,
    };
  }
  const snap = await deps.tasks.waitFinal(
    made.id,
    deps.judgeTimeoutMs ?? DEFAULT_JUDGE_TIMEOUT_MS,
  );
  if (!FINAL.includes(snap.state)) await deps.tasks.cancel(made.id);
  const costed = { ...keys, created: true, costUsd: snap.costUsd };
  if (snap.state !== "completed") {
    return {
      ...costed,
      // A run that ends on its budget or an error records no cost, so it is
      // charged its whole budget: the caps must not be passed unseen.
      costUsd: Math.max(snap.costUsd, budgetUsd),
      verdict: "unknown",
      reason: `judge task ${made.id} ${snap.state}`,
    };
  }
  const parsed = parseVerdict(snap.result ?? "");
  return { ...costed, verdict: parsed.verdict, reason: parsed.reasoning };
}
