import { DomainError } from "../../../../core/shared/domain.error.ts";

/** A report or a finding names a task that does not exist. */
export class UnknownEvidenceTaskError extends DomainError {
  readonly kind = "invalid";

  constructor(taskId: string) {
    super(`no task ${taskId}`);
  }
}
