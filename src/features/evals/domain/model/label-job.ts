import type { LabelEvidence } from "./label.ts";

export type LabelJobState =
  | "working"
  | "labelled"
  | "unsure"
  | "failed"
  | "retried";

/**
 * One labelling attempt (`eval_label_jobs`): the item (task, rubric at one
 * version), the task that labels it and, once it ends, what it answered. An
 * `unsure` answer lives here and writes no label.
 */
export type LabelJob = {
  readonly id: string;
  readonly taskId: string;
  readonly rubric: string;
  readonly rubricSha: string;
  readonly attempt: number;
  readonly labelTaskId: string;
  readonly state: LabelJobState;
  readonly verdict: "pass" | "fail" | "unsure" | null;
  readonly rationale: string | null;
  readonly evidence: LabelEvidence[];
  readonly error: string | null;
  readonly model: string | null;
  readonly createdAt: string;
  readonly endedAt: string | null;
};

/** The single settings row of the labelling dispatcher (`eval_labelling`); it starts off. */
export type LabellingSettings = {
  readonly enabled: boolean;
  readonly maxRunning: number;
  readonly dailyUsd: number;
  readonly taskUsd: number;
};
