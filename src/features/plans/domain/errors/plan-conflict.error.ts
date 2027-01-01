import { DomainError } from "../../../../core/shared/domain.error.ts";

/** The stored plan does not allow the change; the message says why. */
export class PlanConflictError extends DomainError {
  override readonly name = "PlanConflictError";
  readonly kind = "conflict";
}
