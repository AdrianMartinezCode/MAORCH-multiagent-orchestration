/**
 * A stored version that no longer reads as a shape. Not a refusal: the store is
 * broken there, so it is not a `DomainError`.
 */
export class UnreadableShapeError extends Error {
  override readonly name = "UnreadableShapeError";

  constructor(
    readonly id: string,
    readonly version: number,
    /** What is wrong with it. */
    readonly problem: string,
  ) {
    super(
      `The shape \`${id}\`, version ${version}, cannot be read: ${problem}`,
    );
  }
}
