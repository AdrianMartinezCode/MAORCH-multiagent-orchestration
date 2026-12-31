import { DomainError } from "../../../shared/domain.error.ts";

/** An update from someone who is not doing the task. */
export class NotTaskAgentError extends DomainError {
  readonly kind = "invalid";

  constructor() {
    super("update_task works only on a task you are doing, from its thread");
  }
}
