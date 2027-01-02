import type { Approval } from "../../domain/model/approval.ts";
import type { ListOpenApprovalsPort } from "../../ports/in/list-open-approvals.port.ts";
import type { ApprovalRepository } from "../../ports/out/approval.repository.ts";
import type { ListOpenApprovalsQuery } from "./list-open-approvals.query.ts";

export class ListOpenApprovalsUseCase implements ListOpenApprovalsPort {
  constructor(private readonly approvals: Pick<ApprovalRepository, "open">) {}

  execute(_query: ListOpenApprovalsQuery): Approval[] {
    return this.approvals.open();
  }
}
