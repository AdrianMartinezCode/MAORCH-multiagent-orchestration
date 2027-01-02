import { Approval } from "../../domain/model/approval.ts";
import type { ListRejectedApprovalsPort } from "../../ports/in/list-rejected-approvals.port.ts";
import type { ApprovalRepository } from "../../ports/out/approval.repository.ts";
import type { ListRejectedApprovalsQuery } from "./list-rejected-approvals.query.ts";

export class ListRejectedApprovalsUseCase implements ListRejectedApprovalsPort {
  constructor(
    private readonly approvals: Pick<ApprovalRepository, "rejected">,
  ) {}

  execute(_query: ListRejectedApprovalsQuery): Approval[] {
    return this.approvals.rejected().filter(Approval.rejectedByPerson);
  }
}
