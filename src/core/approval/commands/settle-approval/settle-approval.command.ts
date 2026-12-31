import type { GateInput } from "../../../../ports/gate.ts";
import type { GateResult } from "../../../domain/gate.ts";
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
