export class TellRunStarterCommand {
  constructor(
    readonly runId: string,
    readonly message: string,
  ) {}
}
