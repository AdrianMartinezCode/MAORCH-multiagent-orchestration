import { DomainError } from "../../../shared/domain.error.ts";

/** An answer to a question the task no longer asks. */
export class TaskQuestionClosedError extends DomainError {
  readonly kind = "conflict";

  constructor(taskId: string) {
    super(`task ${taskId} no longer asks the question you answered`);
  }
}
