import { DomainError } from "../../../shared/domain.error.ts";

export class TaskWaitsOnAnswerError extends DomainError {
  readonly kind = "invalid";

  constructor(taskId: string) {
    super(
      `task ${taskId} already waits for an answer to a question asked on its behalf, and you are not sent that answer: do not ask or complete it now, finish your other work and end your turn`,
    );
  }
}
