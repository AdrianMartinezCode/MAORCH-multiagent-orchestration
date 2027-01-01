import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import type { ToolCall } from "../../../domain/tool.ts";
import type { StepDecision } from "../../../gate/domain/model/gate-result.ts";

export class RecordTaskToolCallCommand {
  constructor(
    readonly messageId: string,
    readonly agent: AgentId,
    readonly call: ToolCall,
    readonly decision?: StepDecision,
    readonly parent?: string,
  ) {}
}
