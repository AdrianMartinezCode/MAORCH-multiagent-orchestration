import { DomainError } from "../../../shared/domain.error.ts";

/** No agent or team answers to the name. */
export class AgentNotFoundError extends DomainError {
  readonly kind = "not_found";
}
