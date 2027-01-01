import { DomainError } from "../../../../core/shared/domain.error.ts";

export class FeedbackNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor(id: string) {
    super(`no feedback ${id}`);
  }
}
