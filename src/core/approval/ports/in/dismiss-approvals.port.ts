import type { UseCase } from "../../../shared/use-case.ts";
import type { DismissApprovalsCommand } from "../../commands/dismiss-approvals/dismiss-approvals.command.ts";
import type { Approval } from "../../domain/model/approval.ts";

/** Dismisses what is open in the thread; returns the changed approvals. */
export interface DismissApprovalsPort
  extends UseCase<DismissApprovalsCommand, Approval[]> {}
