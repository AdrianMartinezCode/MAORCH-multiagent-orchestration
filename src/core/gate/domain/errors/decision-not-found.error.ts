import { DomainError } from "../../../shared/domain.error.ts";

/** The audit has no decision with this id. */
export class DecisionNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor(id: number) {
    super(`no decision ${id}`);
  }
}
