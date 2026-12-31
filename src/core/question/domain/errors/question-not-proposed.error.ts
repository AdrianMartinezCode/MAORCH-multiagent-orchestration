import { DomainError } from "../../../shared/domain.error.ts";

/** There is no proposed answer to confirm. */
export class QuestionNotProposedError extends DomainError {
  readonly kind = "conflict";

  constructor(id: string) {
    super(`question ${id} has no proposal`);
  }
}
