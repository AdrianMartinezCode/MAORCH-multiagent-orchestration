import type { GateResult } from "../../../gate/domain/model/gate-result.ts";
import type { UseCase } from "../../../shared/use-case.ts";
import type { SettleApprovalCommand } from "../../commands/settle-approval/settle-approval.command.ts";

export type Settled = {
  /** The decision to record and act on; a lost grant turns back into `ask`. */
  result: GateResult;
  /** What the agent is told when the action does not run. */
  text: string;
};

/**
 * After the gate decided: use the grant behind an `approved/0`, or record the
 * request behind an `ask`. Synchronous, so no other call can use the same grant.
 */
export interface SettleApprovalPort
  extends UseCase<SettleApprovalCommand, Settled> {}
