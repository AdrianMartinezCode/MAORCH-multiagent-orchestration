import { DomainError } from "../../../shared/domain.error.ts";

export class ThreadNotATaskError extends DomainError {
  readonly kind = "invalid";

  constructor(thread: string) {
    super(`thread '${thread}' is not a task's`);
  }
}
