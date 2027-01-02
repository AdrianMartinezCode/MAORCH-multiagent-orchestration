import { DomainError } from "../../../shared/domain.error.ts";

/** A decision from before actions were kept: there is nothing to evaluate again. */
export class DecisionWithoutActionError extends DomainError {
  readonly kind = "conflict";

  constructor() {
    super("the decision stored no action term");
  }
}
