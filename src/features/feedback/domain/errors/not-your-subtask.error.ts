import { DomainError } from "../../../../core/shared/domain.error.ts";

export class NotYourSubtaskError extends DomainError {
  readonly kind = "invalid";

  constructor(taskId: string, currentTask: string) {
    super(
      `task ${taskId} is not a subtask of your task ${currentTask}; rate only the subtasks you asked for`,
    );
  }
}
