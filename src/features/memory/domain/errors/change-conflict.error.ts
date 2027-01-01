import { DomainError } from "../../../../core/shared/domain.error.ts";

/** A change that is no longer pending, or whose note moved on. */
export class ChangeConflictError extends DomainError {
  readonly kind = "conflict";
}
