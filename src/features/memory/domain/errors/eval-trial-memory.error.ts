import { DomainError } from "../../../../core/shared/domain.error.ts";

// It names no other scope: the note must not move to role memory instead.
export class EvalTrialMemoryError extends DomainError {
  readonly kind = "invalid";

  constructor() {
    super(
      "an eval trial cannot change project notes: nothing was saved or removed; carry on with your task",
    );
  }
}
