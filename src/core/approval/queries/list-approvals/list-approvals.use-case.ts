import type { CheckThreadVisiblePort } from "../../../task/ports/in/check-thread-visible.port.ts";
import { CheckThreadVisibleQuery } from "../../../task/queries/check-thread-visible/check-thread-visible.query.ts";
import { ApprovalsNotGrantedError } from "../../domain/errors/approvals-not-granted.error.ts";
import type { Approval } from "../../domain/model/approval.ts";
import type { CheckApprovalGrantPort } from "../../ports/in/check-approval-grant.port.ts";
import type { ListApprovalsPort } from "../../ports/in/list-approvals.port.ts";
import type { ListPendingApprovalsPort } from "../../ports/in/list-pending-approvals.port.ts";
import { CheckApprovalGrantQuery } from "../check-approval-grant/check-approval-grant.query.ts";
import { ListPendingApprovalsQuery } from "../list-pending-approvals/list-pending-approvals.query.ts";
import type { ListApprovalsQuery } from "./list-approvals.query.ts";

export class ListApprovalsUseCase implements ListApprovalsPort {
  constructor(
    private readonly listPendingApprovals: ListPendingApprovalsPort,
    private readonly checkThreadVisible: CheckThreadVisiblePort,
    private readonly checkApprovalGrant: CheckApprovalGrantPort,
  ) {}

  /** Throws ApprovalsNotGrantedError for a caller without the human's grant. */
  execute({ caller }: ListApprovalsQuery): Approval[] {
    if (!this.checkApprovalGrant.execute(new CheckApprovalGrantQuery(caller))) {
      throw new ApprovalsNotGrantedError(caller);
    }
    return this.listPendingApprovals
      .execute(new ListPendingApprovalsQuery())
      .filter((approval) =>
        this.checkThreadVisible.execute(
          new CheckThreadVisibleQuery(caller, approval.thread),
        ),
      );
  }
}
