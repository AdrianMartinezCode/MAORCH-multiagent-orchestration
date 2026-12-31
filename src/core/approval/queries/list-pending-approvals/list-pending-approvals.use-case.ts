import type { Approval } from "../../domain/model/approval.ts";
import type { ListPendingApprovalsPort } from "../../ports/in/list-pending-approvals.port.ts";
import type { ApprovalRepository } from "../../ports/out/approval.repository.ts";
import type { ListPendingApprovalsQuery } from "./list-pending-approvals.query.ts";

export class ListPendingApprovalsUseCase implements ListPendingApprovalsPort {
  constructor(
    private readonly approvals: Pick<ApprovalRepository, "pending">,
  ) {}

  execute(_query: ListPendingApprovalsQuery): Approval[] {
    return this.approvals.pending();
  }
}
