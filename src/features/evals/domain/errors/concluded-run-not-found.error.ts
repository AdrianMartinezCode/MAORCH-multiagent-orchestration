import { DomainError } from "../../../../core/shared/domain.error.ts";

export class ConcludedRunNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor(runId: string) {
    super(`no run ${runId}`);
  }
}
