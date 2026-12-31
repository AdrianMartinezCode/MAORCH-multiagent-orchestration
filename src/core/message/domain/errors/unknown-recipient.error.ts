import { DomainError } from "../../../shared/domain.error.ts";

/** Nobody to send to: no such agent or team. The message says which. */
export class UnknownRecipientError extends DomainError {
  readonly kind = "not_found";
}
