export class RecordFindingCommand {
  constructor(
    /** The agent that records it. */
    readonly by: string,
    readonly taskId: string,
    readonly target: string,
    readonly label: string,
    readonly note?: string,
  ) {}
}
