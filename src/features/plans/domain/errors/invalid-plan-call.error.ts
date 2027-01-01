import { DomainError } from "../../../../core/shared/domain.error.ts";

/** A call a plan tool cannot act on; the message says why. */
export class InvalidPlanCallError extends DomainError {
  override readonly name = "InvalidPlanCallError";
  readonly kind = "invalid";
}
