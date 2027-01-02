import { DomainError } from "../../../shared/domain.error.ts";
import type { Question } from "../model/question.ts";

/** For an outside session whose own question was answered: by whom and when (ADR 0223). */
export class QuestionAlreadyAnsweredError extends DomainError {
  readonly kind = "conflict";

  constructor({ id, answeredBy, answeredAt, proposal }: Question) {
    const who =
      answeredBy === "relayed"
        ? `${proposal?.by ?? "a session"} (trusted relay)`
        : "the human";
    super(`question ${id} was already answered by ${who} at ${answeredAt}`);
  }
}
