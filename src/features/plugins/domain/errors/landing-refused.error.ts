import { DomainError } from "../../../../core/shared/domain.error.ts";

/** A landing check refuses the commit; the message says which rule. */
export class LandingRefusedError extends DomainError {
  override readonly name = "LandingRefusedError";
  readonly kind = "invalid";
}
