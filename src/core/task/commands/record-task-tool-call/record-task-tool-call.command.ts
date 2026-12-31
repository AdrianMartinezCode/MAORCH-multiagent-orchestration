import type { StepDecision } from "../../../domain/gate.ts";
import type { AgentId, ToolCall } from "../../../domain/types.ts";

export class RecordTaskToolCallCommand {
  constructor(
    readonly messageId: string,
    readonly agent: AgentId,
    readonly call: ToolCall,
    readonly decision?: StepDecision,
    readonly parent?: string,
  ) {}
}
