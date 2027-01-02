/** One grader's verdict on one dimension of one trial (`eval_results`). */
export type EvalResult = {
  readonly id: string;
  readonly runId: string | null;
  readonly caseId: string;
  readonly trial: number;
  /** "" for a trial that never became a task. */
  readonly taskId: string;
  readonly dimension: string;
  readonly verdict: "pass" | "fail" | "unknown";
  readonly value: number | null;
  readonly grader: string;
  readonly reason: string | null;
  readonly createdAt: string;
  /** For a judge grade: the model that answered, and the hash of the result it judged (the cache keys). */
  readonly judgeModel: string | null;
  readonly resultHash: string | null;
};

/** A judge row of a real task (a row of no run), for the stale sample (ADR 0183) and the weekly judging. */
export type RealJudgeRow = Pick<
  EvalResult,
  "taskId" | "dimension" | "grader" | "verdict" | "reason" | "createdAt"
>;
