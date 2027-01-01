import { DomainError } from "../../../../core/shared/domain.error.ts";

export class ProposalNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor(id: string) {
    super(`no proposal ${id}`);
  }
}
