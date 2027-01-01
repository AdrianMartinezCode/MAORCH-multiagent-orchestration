export class CancelEvalRunCommand {
  constructor(
    readonly runId: string,
    /** The agent that asks: only the run's starter may. */
    readonly caller: string,
  ) {}
}
