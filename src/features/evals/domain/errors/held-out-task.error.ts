import { DomainError } from "../../../../core/shared/domain.error.ts";
import { heldOutTask } from "../model/task-trace.ts";

/** A held-out run's task is never shown (ADR 0167). */
export class HeldOutTaskError extends DomainError {
  readonly kind = "denied";

  constructor(taskId: string) {
    super(heldOutTask(taskId));
  }
}
