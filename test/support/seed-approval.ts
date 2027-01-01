// Approvals in the state a test or a demo needs, made and changed by the rules of
// the real ones, so a seed cannot hold one the system would never make.
import { randomBytes } from "node:crypto";
import { DismissApprovalsCommand } from "../../src/core/approval/commands/dismiss-approvals/dismiss-approvals.command.ts";
import { DismissApprovalsUseCase } from "../../src/core/approval/commands/dismiss-approvals/dismiss-approvals.use-case.ts";
import { RequestApprovalCommand } from "../../src/core/approval/commands/request-approval/request-approval.command.ts";
import { RequestApprovalUseCase } from "../../src/core/approval/commands/request-approval/request-approval.use-case.ts";
import { ApprovalNotFoundError } from "../../src/core/approval/domain/errors/approval-not-found.error.ts";
import { ApprovalNotPendingError } from "../../src/core/approval/domain/errors/approval-not-pending.error.ts";
import {
  Approval,
  type NewApproval,
} from "../../src/core/approval/domain/model/approval.ts";
import type { RequestedApproval } from "../../src/core/approval/ports/in/request-approval.port.ts";
import type { ApprovalRepository } from "../../src/core/approval/ports/out/approval.repository.ts";
import type { Caller } from "../../src/core/shared/caller.ts";

const clock = { now: () => Date.now() };
const ids = { approvalId: () => randomBytes(4).toString("hex") };

/** The thread's pending request for the same agent and key, or a new one. */
export const requestApproval = (
  approvals: ApprovalRepository,
  request: NewApproval,
): RequestedApproval =>
  new RequestApprovalUseCase(approvals, ids, clock).execute(
    new RequestApprovalCommand(request),
  );

/** Approves or rejects it, with no message to the agent. */
export function resolveApproval(
  approvals: ApprovalRepository,
  id: string,
  approve: boolean,
  reason?: string,
  by: Caller = "human",
): Approval {
  const pending = approvals.get(id);
  if (!pending) throw new ApprovalNotFoundError(id);
  const at = new Date(clock.now()).toISOString();
  const decided = Approval.decide(pending, approve, { by, reason }, at);
  if (!decided) throw new ApprovalNotPendingError(id, pending.status);
  approvals.save(decided);
  return decided;
}

/** Uses a grant; false when there is none to use. */
export function spendApproval(
  approvals: ApprovalRepository,
  id: string,
): boolean {
  const grant = approvals.get(id);
  const used = grant && Approval.use(grant);
  if (used) approvals.save(used);
  return !!used;
}

/** Dismisses what is open in the thread. */
export const dismissApprovals = (
  approvals: ApprovalRepository,
  thread: string,
  reason: string,
): Approval[] =>
  new DismissApprovalsUseCase(approvals, clock).execute(
    new DismissApprovalsCommand(thread, reason),
  );
