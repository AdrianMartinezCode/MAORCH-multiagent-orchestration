import type { UseCase } from "../../../shared/use-case.ts";
import type { GrantApprovalCommand } from "../../commands/grant-approval/grant-approval.command.ts";
import type { Approval } from "../../domain/model/approval.ts";

/**
 * The thread's pending request for the same agent and key, or a new one,
 * approved at once by the caller. Runs inside the caller's transaction and
 * announces nothing.
 */
export interface GrantApprovalPort
  extends UseCase<GrantApprovalCommand, Approval> {}
