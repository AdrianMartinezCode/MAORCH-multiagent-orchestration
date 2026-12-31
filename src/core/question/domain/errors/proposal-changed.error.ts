import { DomainError } from "../../../shared/domain.error.ts";

/** The proposal to confirm is not the one the human saw. */
export class ProposalChangedError extends DomainError {
  readonly kind = "conflict";

  constructor(id: string) {
    super(`the proposal on question ${id} changed; look at it again`);
  }
}
