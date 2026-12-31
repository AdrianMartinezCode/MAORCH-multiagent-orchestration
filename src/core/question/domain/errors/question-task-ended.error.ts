import { DomainError } from "../../../shared/domain.error.ts";

/** The task it belonged to ended, so the question was dismissed (ADR 0093). */
export class QuestionTaskEndedError extends DomainError {
  readonly kind = "conflict";

  constructor(id: string, why: string) {
    super(`question ${id} belongs to an ended task (${why}); dismissed`);
  }
}
