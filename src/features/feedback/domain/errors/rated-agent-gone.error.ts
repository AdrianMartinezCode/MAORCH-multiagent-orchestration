import { DomainError } from "../../../../core/shared/domain.error.ts";

export class RatedAgentGoneError extends DomainError {
  readonly kind = "not_found";

  constructor(agent: string) {
    super(`agent ${agent} no longer exists`);
  }
}
