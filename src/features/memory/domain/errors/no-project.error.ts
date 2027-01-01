import { DomainError } from "../../../../core/shared/domain.error.ts";

export class NoProjectError extends DomainError {
  readonly kind = "invalid";

  constructor() {
    super(
      "this turn has no project; use scope role or a task that names a workspace",
    );
  }
}
