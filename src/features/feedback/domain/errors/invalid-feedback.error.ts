import { DomainError } from "../../../../core/shared/domain.error.ts";

/** A field of a feedback, a query or a resolution with a value it cannot take. */
export class InvalidFeedbackError extends DomainError {
  readonly kind = "invalid";
}
