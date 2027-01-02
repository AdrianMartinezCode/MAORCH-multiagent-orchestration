export class CancelSubtasksCommand {
  constructor(
    readonly taskId: string,
    /** Their error, instead of `canceled with task <id>`. */
    readonly reason?: string,
  ) {}
}
