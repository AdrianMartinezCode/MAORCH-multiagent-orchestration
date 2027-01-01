/** The human stops any task (ADR 0058). */
export class StopTaskCommand {
  constructor(readonly taskId: string) {}
}
