import { DomainError } from "../../../shared/domain.error.ts";
import type { ApprovalStatus } from "../model/approval.ts";

export class ApprovalNotPendingError extends DomainError {
  readonly kind = "conflict";

  constructor(
    readonly id: string,
    readonly status: ApprovalStatus,
  ) {
    super(`approval ${id} is ${status}, not pending`);
  }
}
