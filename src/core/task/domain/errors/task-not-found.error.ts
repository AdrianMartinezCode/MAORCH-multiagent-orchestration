import { DomainError } from "../../../shared/domain.error.ts";

/** A task the caller may not read: unknown, or neither theirs nor below one of theirs. */
export class TaskNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor(id: string) {
    super(`no task ${id} of yours`);
  }
}
