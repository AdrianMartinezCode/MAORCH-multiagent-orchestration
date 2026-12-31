import { DomainError } from "../../../shared/domain.error.ts";

/** A question that cannot be asked: no text, or options that do not fit. */
export class InvalidQuestionError extends DomainError {
  readonly kind = "invalid";
}
