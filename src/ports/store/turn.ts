import type { AgentId } from "../../core/agent/domain/model/agent-id.ts";
import type { TurnMetrics } from "../../core/turn/domain/model/turn-metrics.ts";
import type { ToolCall } from "../../core/turn/domain/model/tool-call.ts";

export type TurnRecord = {
  messageId: string;
  agent: AgentId;
  outputText: string;
  toolCalls: ToolCall[];
  /** What the turn used (ADR 0053). */
  metrics?: TurnMetrics;
};

/** Committed turns. Their steps are saved through `StepStore` in the same transaction. */
export interface TurnRepo {
  saveTurn(turn: TurnRecord): void;
}
