import { DomainError } from "../../../../core/shared/domain.error.ts";

/** An eval trial, or a task inside the tree of one, is never rated (ADR 0162). */
export class TrialNotRatedError extends DomainError {
  readonly kind = "invalid";

  constructor(taskId: string) {
    super(`task ${taskId} is an eval trial and is not rated`);
  }
}
