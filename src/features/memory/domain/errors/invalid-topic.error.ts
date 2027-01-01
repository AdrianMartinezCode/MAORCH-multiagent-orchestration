import { DomainError } from "../../../../core/shared/domain.error.ts";

/** A topic name that may not be used, or a topic that may not be written. */
export class InvalidTopicError extends DomainError {
  readonly kind = "invalid";
}
