export class RecordLabelCommand {
  constructor(
    readonly taskId: string,
    readonly rubric: string,
    /** `pass` or `fail`; anything else is refused. */
    readonly verdict: string,
    readonly by: string,
  ) {}
}
