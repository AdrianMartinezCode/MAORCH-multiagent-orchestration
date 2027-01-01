export class EndThreadCommand {
  constructor(
    readonly thread: string,
    /** Kept on each stopped message and dismissed approval. */
    readonly reason: string,
  ) {}
}
