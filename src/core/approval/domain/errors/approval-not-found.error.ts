import { DomainError } from "../../../shared/domain.error.ts";

export class ApprovalNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor(readonly id: string) {
    super(`no approval ${id}`);
  }
}
