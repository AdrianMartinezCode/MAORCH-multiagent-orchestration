import { Approval } from "../../../../core/approval/domain/model/approval.ts";
import { ListPendingApprovalsQuery } from "../../../../core/approval/queries/list-pending-approvals/list-pending-approvals.query.ts";
import type { CliCommand } from "../../../../features/adapter-types.ts";

/** Lists pending approvals, oldest first (ADR 0037). */
export const listPendingApprovalsCli: CliCommand = {
  name: "approvals",
  usage:
    "approvals                               list actions waiting for your approval",
  run(ctx) {
    const pending = ctx.approvals.listPending.execute(
      new ListPendingApprovalsQuery(),
    );
    if (pending.length === 0) ctx.out("no pending approvals");
    for (const a of pending) {
      ctx.out(
        `${a.id}  ${a.agent}  ${Approval.summarize(a)}  (${a.rule}, thread ${a.thread})`,
      );
    }
  },
};
