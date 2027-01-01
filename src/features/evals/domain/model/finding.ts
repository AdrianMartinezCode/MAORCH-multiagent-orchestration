/** A failure the evals team labelled in one task (`eval_findings`, ADR 0162 §6). */
export type Finding = {
  readonly id: string;
  readonly taskId: string;
  /** An agent id or `team:<id>`. */
  readonly target: string;
  readonly label: string;
  readonly note: string | null;
  /** The agent that recorded it. */
  readonly by: string;
  readonly at: string;
};
