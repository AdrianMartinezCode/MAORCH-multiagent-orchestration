export class DismissApprovalsCommand {
  constructor(
    readonly thread: string,
    /** Kept in each approval's reason. */
    readonly reason: string,
  ) {}
}
