export class JudgeItemCommand {
  constructor(
    /** The task whose result is judged. */
    readonly taskId: string,
    readonly result: string | null,
    /** The rubric's name. */
    readonly rubric: string,
    /** The dimension the grade is written under. */
    readonly dim: string,
    /** `evals:<run>` or `evals:judge`. */
    readonly requestedBy: string,
    /** What may still be spent, so the judge task never goes over a run's budget. */
    readonly leftUsd?: number,
    /** Wait on a judge task that is already open, but start none. */
    readonly startNone?: boolean,
    /**
     * Also read a judge task on the same input that was made since then, ended
     * and has no row of its own.
     */
    readonly endedSince?: string,
  ) {}
}
