import { DomainError } from "../../../../core/shared/domain.error.ts";

/** Git cannot tell or do what a landing needs; the message says what failed. */
export class LandingGitError extends DomainError {
  override readonly name = "LandingGitError";
  readonly kind = "invalid";
}
