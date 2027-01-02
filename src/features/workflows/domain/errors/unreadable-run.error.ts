/**
 * A stored run that no longer reads. Not a refusal: the store is broken there,
 * so it is not a `DomainError`.
 */
export class UnreadableRunError extends Error {
  override readonly name = "UnreadableRunError";

  constructor(
    readonly runId: string,
    /** What is wrong with it. */
    readonly problem: string,
  ) {
    super(`The run \`${runId}\` cannot be read: ${problem}`);
  }
}
