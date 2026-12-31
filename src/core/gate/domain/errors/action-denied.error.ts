import { DomainError } from "../../../shared/domain.error.ts";

/** The gate did not allow the action; the message describes its decision. */
export class ActionDeniedError extends DomainError {
  readonly kind = "denied";
}
