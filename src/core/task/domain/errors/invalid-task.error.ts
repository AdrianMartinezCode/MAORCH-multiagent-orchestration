import { DomainError } from "../../../shared/domain.error.ts";

/** A task action that does not make sense; a missing task on reply or cancel is one too. */
export class InvalidTaskError extends DomainError {
  readonly kind = "invalid";
}
