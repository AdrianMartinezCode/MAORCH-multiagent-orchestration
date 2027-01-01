import { DomainError } from "../../../../core/shared/domain.error.ts";

/** The run's workflow folder does not read; the message says why. */
export class UnreadableWorkflowError extends DomainError {
  override readonly name = "UnreadableWorkflowError";
  readonly kind = "invalid";
}
