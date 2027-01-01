import { DomainError } from "../../../shared/domain.error.ts";

/** A task the caller may not read: unknown, or neither theirs nor below one of theirs. */
export class TaskNotFoundError extends DomainError {
  readonly kind = "not_found";

  /**
   * `ofCaller: false` for the person, who reads any task: it is just unknown.
   * `named: false` leaves the id out, as the person's cancel words it.
   */
  constructor(id: string, { ofCaller = true, named = true } = {}) {
    const yours = ofCaller ? " of yours" : "";
    super(named ? `no task ${id}${yours}` : "no such task");
  }
}
