import type { GateInput } from "../../../gate/ports/out/action.policy.ts";
import type { GateResult } from "../../../gate/domain/model/gate-result.ts";
import type { Message } from "../../../message/domain/model/message.ts";
import type { Audited } from "../../domain/model/approval.ts";

export class SettleApprovalCommand {
  constructor(
    readonly input: GateInput,
    readonly result: GateResult,
    readonly audited: Audited,
    /** The message whose turn asked. */
    readonly trigger: Pick<Message, "id" | "thread">,
  ) {}
}
