import { DomainError } from "../../../shared/domain.error.ts";

export class TargetAgentNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor(agent: string) {
    super(`no agent ${agent}`);
  }
}
