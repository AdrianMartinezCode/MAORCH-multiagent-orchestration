import type { Message } from "../../../message/domain/model/message.ts";
import type { UseCase } from "../../../shared/use-case.ts";
import type { DecideApprovalCommand } from "../../commands/decide-approval/decide-approval.command.ts";
import type { Approval } from "../../domain/model/approval.ts";

export type DecidedApproval = { approval: Approval; message: Message };

/**
 * The human, or an outside caller they granted (ADR 0093), approves or
 * rejects: the status changes and the agent gets a message in the same
 * thread, in one unit of work. Throws when the approval does not exist, is not
 * pending, or belongs to an ended task (it is dismissed then).
 */
export interface DecideApprovalPort
  extends UseCase<DecideApprovalCommand, DecidedApproval> {}
