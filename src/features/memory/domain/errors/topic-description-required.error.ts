import { DomainError } from "../../../../core/shared/domain.error.ts";

export class TopicDescriptionRequiredError extends DomainError {
  readonly kind = "invalid";

  constructor(topic: string) {
    super(`topic '${topic}' is new; give it a description`);
  }
}
