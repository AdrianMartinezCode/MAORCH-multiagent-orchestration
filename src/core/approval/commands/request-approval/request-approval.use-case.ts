import type { Clock } from "../../../../ports/clock.ts";
import type { Ids } from "../../../../ports/ids.ts";
import { Approval } from "../../domain/model/approval.ts";
import type {
  RequestApprovalPort,
  RequestedApproval,
} from "../../ports/in/request-approval.port.ts";
import type { ApprovalRepository } from "../../ports/out/approval.repository.ts";
import type { RequestApprovalCommand } from "./request-approval.command.ts";

/** Runs inside the caller's transaction and publishes nothing. */
export class RequestApprovalUseCase implements RequestApprovalPort {
  constructor(
    private readonly approvals: Pick<ApprovalRepository, "pendingFor" | "add">,
    private readonly ids: Pick<Ids, "approvalId">,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ request }: RequestApprovalCommand): RequestedApproval {
    const { agent, thread, key } = request;
    const existing = this.approvals.pendingFor(agent, thread, key);
    if (existing) return { approval: existing, created: false };
    const at = new Date(this.clock.now()).toISOString();
    const approval = Approval.create(
      { ...request, id: this.ids.approvalId() },
      at,
    );
    this.approvals.add(approval);
    return { approval, created: true };
  }
}
