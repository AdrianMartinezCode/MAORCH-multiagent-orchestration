import { DomainError } from "../../../../core/shared/domain.error.ts";

/** An agent or folder named to a move does not exist: nothing is written. */
export class UnknownMoveSelectorError extends DomainError {
  readonly kind = "not_found";
}
