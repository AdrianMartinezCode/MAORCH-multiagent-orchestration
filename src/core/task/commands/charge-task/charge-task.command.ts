export class ChargeTaskCommand {
  constructor(
    readonly thread: string,
    readonly costUsd?: number,
  ) {}
}
