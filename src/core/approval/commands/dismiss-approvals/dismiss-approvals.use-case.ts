import type { Clock } from "../../../../ports/clock.ts";
import { Approval } from "../../domain/model/approval.ts";
import type { DismissApprovalsPort } from "../../ports/in/dismiss-approvals.port.ts";
import type { ApprovalRepository } from "../../ports/out/approval.repository.ts";
import type { DismissApprovalsCommand } from "./dismiss-approvals.command.ts";

/** Runs inside the caller's transaction and publishes nothing. */
export class DismissApprovalsUseCase implements DismissApprovalsPort {
  constructor(
    private readonly approvals: Pick<
      ApprovalRepository,
      "openOfThread" | "save"
    >,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ thread, reason }: DismissApprovalsCommand): Approval[] {
    const at = new Date(this.clock.now()).toISOString();
    return this.approvals.openOfThread(thread).flatMap((open) => {
      const dismissed = Approval.dismiss(open, reason, at);
      if (!dismissed) return [];
      this.approvals.save(dismissed);
      return [dismissed];
    });
  }
}
