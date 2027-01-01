import { DomainError } from "../../../../core/shared/domain.error.ts";

export class NotAReactionError extends DomainError {
  readonly kind = "invalid";

  constructor(feedbackId: string, source: string) {
    super(
      `feedback ${feedbackId} is not a reaction (its source is ${source}): nothing to confirm`,
    );
  }
}
