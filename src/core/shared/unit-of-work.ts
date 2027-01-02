/** Makes several writes commit together or not at all (patterns.md). */
export interface UnitOfWork {
  /** `work` is synchronous: a transaction cannot span an `await`. */
  run<T>(work: () => T): T;
}
