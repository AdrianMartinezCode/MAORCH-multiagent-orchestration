import { DomainError } from "../../../../core/shared/domain.error.ts";

/** A run that cannot be canceled: it ended, or this process does not work on it. */
export class EvalRunNotRunningError extends DomainError {
  readonly kind = "conflict";
}
