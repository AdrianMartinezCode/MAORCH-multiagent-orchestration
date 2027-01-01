import { DomainError } from "../../../shared/domain.error.ts";

/** A workflow folder does not read; the message says why. */
export class UnreadableWorkflowError extends DomainError {
  override readonly name = "UnreadableWorkflowError";
  readonly kind = "invalid";
}
