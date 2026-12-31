import type { GateInput } from "../../../../ports/gate.ts";
import type { Envelope, GateResult } from "../../../domain/types.ts";
import type { Audited } from "../../domain/model/approval.ts";

export class SettleApprovalCommand {
  constructor(
    readonly input: GateInput,
    readonly result: GateResult,
    readonly audited: Audited,
    /** The message whose turn asked. */
    readonly trigger: Pick<Envelope, "id" | "thread">,
  ) {}
}
