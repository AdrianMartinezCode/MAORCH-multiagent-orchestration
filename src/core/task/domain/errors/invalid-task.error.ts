import { DomainError } from "../../../shared/domain.error.ts";

/** A blank input, or a missing task on reply or cancel. */
export class InvalidTaskError extends DomainError {
  readonly kind = "invalid";
}
