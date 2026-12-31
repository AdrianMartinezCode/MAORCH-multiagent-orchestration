import { DomainError } from "../../../shared/domain.error.ts";

/** A question that can no longer be answered as asked: answered, dismissed or changed. */
export class QuestionClosedError extends DomainError {
  readonly kind = "conflict";
}
