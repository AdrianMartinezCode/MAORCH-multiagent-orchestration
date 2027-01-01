import { DomainError } from "../../../../core/shared/domain.error.ts";

export class NotYourEvalRunError extends DomainError {
  readonly kind = "denied";

  constructor(runId: string) {
    super(`run ${runId} was not started by you`);
  }
}
