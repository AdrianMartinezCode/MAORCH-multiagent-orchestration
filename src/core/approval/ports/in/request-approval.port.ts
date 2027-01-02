import type { UseCase } from "../../../shared/use-case.ts";
import type { RequestApprovalCommand } from "../../commands/request-approval/request-approval.command.ts";
import type { Approval } from "../../domain/model/approval.ts";

export type RequestedApproval = { approval: Approval; created: boolean };

/**
 * The thread's pending request for the same agent and key, or a new one
 * (ADR 0191). `created` says which.
 */
export interface RequestApprovalPort
  extends UseCase<RequestApprovalCommand, RequestedApproval> {}
