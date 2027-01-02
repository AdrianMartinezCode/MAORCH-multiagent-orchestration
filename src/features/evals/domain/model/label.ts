import type { Split } from "./judge.ts";

/** One piece of evidence an agent label names. */
export type LabelEvidence =
  | { kind: "step"; taskId: string; step: number; quote: string }
  | { kind: "result"; quote: string }
  | { kind: "file"; path: string; line: number; quote: string };

/** A label as written (`eval_labels`): one per task, rubric and labeller. */
export type Label = {
  readonly id: string;
  readonly taskId: string;
  readonly rubric: string;
  readonly verdict: "pass" | "fail";
  /** `human`, an agent id or `external:<name>`. */
  readonly by: string;
  readonly split: Split;
  readonly at: string;
  /** For an agent label: the rubric version it was made against, and the model that made it. */
  readonly rubricSha?: string;
  readonly model?: string;
};

/**
 * The label that counts for one task and rubric: the human's, else the latest
 * written, else for `overall` the task's rating (`by: feedback:<rater>`). The
 * split is worked out from the task id.
 */
export type ResolvedLabel = Omit<Label, "id"> & {
  /**
   * For an agent's `overall` label: the task's rating label, which counts
   * instead of the agent's in calibration.
   */
  readonly rating?: Omit<Label, "id">;
};
