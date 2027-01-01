import { DomainError } from "../../../shared/domain.error.ts";

export class TargetTaskNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor(taskId: string) {
    super(`no task ${taskId} of yours`);
  }
}
