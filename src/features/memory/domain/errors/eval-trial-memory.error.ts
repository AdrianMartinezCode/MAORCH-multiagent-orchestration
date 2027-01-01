import { DomainError } from "../../../../core/shared/domain.error.ts";

// It names no other scope: the note must not move to role memory instead.
export class EvalTrialMemoryError extends DomainError {
  readonly kind = "invalid";

  constructor() {
    super(
      "an eval trial repo keeps no project memory: nothing was saved; carry on with your task",
    );
  }
}
