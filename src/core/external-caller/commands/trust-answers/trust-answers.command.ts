export class TrustAnswersCommand {
  constructor(
    readonly name: string,
    /** False makes its answers wait for Confirm again. */
    readonly on: boolean,
  ) {}
}
