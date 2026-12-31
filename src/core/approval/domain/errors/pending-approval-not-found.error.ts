import { DomainError } from "../../../shared/domain.error.ts";

/** An outside caller decides only what `list_approvals` shows it (ADR 0093). */
export class PendingApprovalNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor(id: string) {
    super(`no pending approval ${id} of yours`);
  }
}
