import type { AgentId } from "../../agent/domain/model/agent-id.ts";
import type { GateResult } from "../../gate/domain/model/gate-result.ts";

export class DenyTurnCommand {
  constructor(
    readonly messageId: string,
    readonly agent: AgentId,
    readonly check: GateResult,
    readonly error: string,
  ) {}
}
