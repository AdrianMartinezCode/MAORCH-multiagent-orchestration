import { DomainError } from "../../../shared/domain.error.ts";

/** For an outside session: its text does not say whether the question exists. */
export class PendingQuestionNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor(id: string) {
    super(`no pending question ${id} of yours`);
  }
}
