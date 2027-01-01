import { DomainError } from "../../../../core/shared/domain.error.ts";

/** A curator changes only the feedback its own task triages. */
export class NotTriagedHereError extends DomainError {
  readonly kind = "invalid";

  constructor(feedbackId: string, triageTaskId: string | undefined) {
    super(
      `feedback ${feedbackId} is not the one your task triages${
        triageTaskId ? ` (task ${triageTaskId} does)` : ""
      }`,
    );
  }
}
