import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";

export class ImmediateUnitOfWork implements UnitOfWork {
  run<T>(work: () => T): T {
    return work();
  }
}
