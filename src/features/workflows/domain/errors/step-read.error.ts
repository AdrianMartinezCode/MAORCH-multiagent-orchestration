import { DomainError } from "../../../../core/shared/domain.error.ts";

/** A step that is not there, or that the caller may not read. */
export class StepReadError extends DomainError {
  readonly kind = "invalid";
}
