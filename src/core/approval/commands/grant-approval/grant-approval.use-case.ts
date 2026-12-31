import type { Clock } from "../../../../ports/clock.ts";
import { ApprovalNotPendingError } from "../../domain/errors/approval-not-pending.error.ts";
import { Approval } from "../../domain/model/approval.ts";
import type { GrantApprovalPort } from "../../ports/in/grant-approval.port.ts";
import type { RequestApprovalPort } from "../../ports/in/request-approval.port.ts";
import type { ApprovalRepository } from "../../ports/out/approval.repository.ts";
import { RequestApprovalCommand } from "../request-approval/request-approval.command.ts";
import type { GrantApprovalCommand } from "./grant-approval.command.ts";

/** Runs inside the caller's transaction and publishes nothing. */
export class GrantApprovalUseCase implements GrantApprovalPort {
  constructor(
    private readonly approvals: Pick<ApprovalRepository, "save">,
    private readonly requestApproval: RequestApprovalPort,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ caller, request, reason }: GrantApprovalCommand): Approval {
    const { approval } = this.requestApproval.execute(
      new RequestApprovalCommand(request),
    );
    const at = new Date(this.clock.now()).toISOString();
    const granted = Approval.decide(approval, true, { by: caller, reason }, at);
    // The request above is pending, so this only guards the type.
    if (!granted) {
      throw new ApprovalNotPendingError(approval.id, approval.status);
    }
    this.approvals.save(granted);
    return granted;
  }
}
