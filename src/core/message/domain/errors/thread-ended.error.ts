import { DomainError } from "../../../shared/domain.error.ts";

export class ThreadEndedError extends DomainError {
  readonly kind = "conflict";

  constructor(thread: string) {
    super(`thread '${thread}' has ended`);
  }
}
