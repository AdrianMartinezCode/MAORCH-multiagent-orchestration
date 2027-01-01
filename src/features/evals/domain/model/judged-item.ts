/** The latest answer of one judge (a rubric at one version, one model) on one task. */
export type JudgedItem = {
  readonly taskId: string;
  /** The agent that ran the task. */
  readonly agent: string;
  readonly rubric: string;
  readonly rubricSha: string;
  readonly judgeModel: string;
  readonly verdict: "pass" | "fail" | "unknown";
  readonly reason: string | null;
  readonly at: string;
};

/** A completed real task the weekly sampler may judge. */
export type SampleCandidate = {
  readonly id: string;
  readonly agent: string;
  readonly team: string | null;
  readonly createdAt: string;
  readonly requestedBy: string;
  readonly result: string | null;
  /** The task has any feedback. */
  readonly rated: boolean;
};
