import { DomainError } from "../../../shared/domain.error.ts";

export class QuestionNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor(id: string) {
    super(`no question ${id}`);
  }
}
