import { DomainError } from "../../../../core/shared/domain.error.ts";

/** A `task_id` outside the caller's own chain of tasks. */
export class TaskNotAboveError extends DomainError {
  override readonly name = "TaskNotAboveError";
  readonly kind = "denied";

  constructor(taskId: string) {
    super(`task ${taskId} is neither your task nor above it`);
  }
}
