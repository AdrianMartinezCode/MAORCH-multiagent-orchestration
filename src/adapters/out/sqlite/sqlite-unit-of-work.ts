import type { UnitOfWork } from "../../../core/shared/unit-of-work.ts";
import type { Transactional } from "../../../ports/store/store.ts";

export class SqliteUnitOfWork implements UnitOfWork {
  constructor(private readonly store: Transactional) {}

  run<T>(work: () => T): T {
    return this.store.transaction(work);
  }
}
