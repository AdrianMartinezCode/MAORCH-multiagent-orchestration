import { DomainError } from "../../../shared/domain.error.ts";

export class QuestionAnsweredError extends DomainError {
  readonly kind = "conflict";

  constructor(id: string) {
    super(`question ${id} is already answered`);
  }
}
