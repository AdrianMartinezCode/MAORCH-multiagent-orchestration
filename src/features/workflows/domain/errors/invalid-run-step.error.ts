import { DomainError } from "../../../../core/shared/domain.error.ts";

/** A step that the run cannot take in the state it is in. */
export class InvalidRunStepError extends DomainError {
  override readonly name = "InvalidRunStepError";
  readonly kind = "conflict";
}
