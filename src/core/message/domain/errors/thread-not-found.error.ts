import { DomainError } from "../../../shared/domain.error.ts";

/** A thread with no messages. */
export class ThreadNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor(id: string) {
    super(`no thread '${id}'`);
  }
}
