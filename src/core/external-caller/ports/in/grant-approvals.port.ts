import type { UseCase } from "../../../shared/use-case.ts";
import type { GrantApprovalsCommand } from "../../commands/grant-approvals/grant-approvals.command.ts";

/** For the human's CLI only (ADR 0093). False when there is no such caller. */
export interface GrantApprovalsPort
  extends UseCase<GrantApprovalsCommand, boolean> {}
