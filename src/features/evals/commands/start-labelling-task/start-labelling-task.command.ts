export class StartLabellingTaskCommand {
  constructor(
    readonly taskId: string,
    readonly rubric: string,
    /** The labeller. */
    readonly agent: string,
    /** `evals:label`, or `evals:label-trial`. */
    readonly caller: string,
    readonly taskUsd: number,
    /** The job made with the task; none for a trial. */
    readonly job?: {
      rubricSha: string;
      attempt: number;
      /** The job marked as retried with it. */
      retries?: string;
    },
  ) {}
}
