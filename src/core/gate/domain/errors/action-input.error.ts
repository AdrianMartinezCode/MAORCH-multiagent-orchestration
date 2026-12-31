import { DomainError } from "../../../shared/domain.error.ts";
import type { ActionError } from "../model/explanation.ts";

/** The action or a fact to evaluate is wrong; `body` says which and where. */
export class ActionInputError extends DomainError {
  readonly kind = "invalid";

  constructor(readonly body: ActionError) {
    super(body.message);
  }
}
