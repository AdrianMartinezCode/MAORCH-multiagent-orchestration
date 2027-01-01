import { DomainError } from "../../../shared/domain.error.ts";

/** A task the caller may not read: unknown, or neither theirs nor below one of theirs. */
export class TaskNotFoundError extends DomainError {
  readonly kind = "not_found";

  /** `ofCaller: false` for the person, who reads any task: it is just unknown. */
  constructor(id: string, { ofCaller = true } = {}) {
    super(ofCaller ? `no task ${id} of yours` : `no task ${id}`);
  }
}
