import { DomainError } from "../../../shared/domain.error.ts";

/** A message with nothing to say. */
export class EmptyMessageError extends DomainError {
  readonly kind = "invalid";

  constructor() {
    super("message body is empty");
  }
}
