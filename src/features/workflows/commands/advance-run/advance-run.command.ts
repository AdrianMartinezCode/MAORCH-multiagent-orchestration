export class AdvanceRunCommand {
  constructor(
    readonly runId: string,
    /** The engine failed too often: end the run as `stopped`. */
    readonly giveUp: boolean = false,
  ) {}
}
