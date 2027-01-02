export class TellRunEndCommand {
  constructor(
    readonly runId: string,
    readonly message: string,
  ) {}
}
