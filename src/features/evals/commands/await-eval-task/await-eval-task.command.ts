export class AwaitEvalTaskCommand {
  constructor(
    readonly taskId: string,
    /** Who made the task, and so may wait for it and cancel it. */
    readonly requestedBy: string,
    readonly timeoutMs: number,
  ) {}
}
