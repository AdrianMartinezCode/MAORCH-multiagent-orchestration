export class FailMessageCommand {
  constructor(
    readonly id: string,
    /** Kept on the message. */
    readonly reason: string,
  ) {}
}
