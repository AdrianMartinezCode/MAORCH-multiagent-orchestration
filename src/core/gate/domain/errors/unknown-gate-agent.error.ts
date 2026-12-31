import { DomainError } from "../../../shared/domain.error.ts";

/** The rules know no agent of this name. */
export class UnknownGateAgentError extends DomainError {
  readonly kind = "not_found";
}
