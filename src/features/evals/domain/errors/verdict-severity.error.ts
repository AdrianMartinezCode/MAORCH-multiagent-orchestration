import { DomainError } from "../../../../core/shared/domain.error.ts";

/** A confirmed verdict without a severity, or a severity on another verdict. */
export class VerdictSeverityError extends DomainError {
  readonly kind = "invalid";
}
