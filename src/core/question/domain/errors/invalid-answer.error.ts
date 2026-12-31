import { DomainError } from "../../../shared/domain.error.ts";

/** An answer, or a relayed one, that does not fit its question. */
export class InvalidAnswerError extends DomainError {
  readonly kind = "invalid";
}
