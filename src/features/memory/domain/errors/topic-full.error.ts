import { DomainError } from "../../../../core/shared/domain.error.ts";
import { TOPIC_NOTES_MAX } from "../model/memory-section.ts";

export class TopicFullError extends DomainError {
  readonly kind = "invalid";

  constructor(topic: string) {
    super(
      `topic '${topic}' has ${TOPIC_NOTES_MAX} notes; forget or merge some first`,
    );
  }
}
