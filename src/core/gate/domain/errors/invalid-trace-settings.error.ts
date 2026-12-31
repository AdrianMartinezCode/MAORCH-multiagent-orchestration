import { DomainError } from "../../../shared/domain.error.ts";

/** A trace setting that cannot be stored; the old one stays. */
export class InvalidTraceSettingsError extends DomainError {
  readonly kind = "invalid";
}
