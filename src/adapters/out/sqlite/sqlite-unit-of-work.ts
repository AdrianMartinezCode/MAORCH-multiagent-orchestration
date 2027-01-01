import type { UnitOfWork } from "../../../core/shared/unit-of-work.ts";

/** Runs several writes as one: they commit or roll back together. */
export interface Transactional {
  /** Runs `fn` in one transaction; everything in it commits or rolls back together. */
  transaction<T>(fn: () => T): T;
}

export class SqliteUnitOfWork implements UnitOfWork {
  constructor(private readonly store: Transactional) {}

  run<T>(work: () => T): T {
    return this.store.transaction(work);
  }
}
