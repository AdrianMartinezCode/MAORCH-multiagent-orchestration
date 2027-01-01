import { DomainError } from "../../../../core/shared/domain.error.ts";

export class EvalRunNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor(runId: string) {
    super(`no run ${runId}`);
  }
}
