import { DomainError } from "../../../../core/shared/domain.error.ts";

/** Why a `propose_change` batch is not put before the gate. */
export class ProposalRefusedError extends DomainError {
  readonly kind = "invalid";
}
