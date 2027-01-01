import type { AgentId } from "../../agent/domain/model/agent-id.ts";
import type { AuditEntry } from "../../gate/domain/model/audit-entry.ts";
import type {
  Message,
  NewMessage,
} from "../../message/domain/model/message.ts";
import type { NewQuestion } from "../../question/domain/model/question.ts";
import type { TaskChange } from "../../task/domain/model/task-change.ts";
import type { ToolCall } from "../../turn/domain/model/tool-call.ts";
import type { TurnMetrics } from "../../turn/domain/model/turn-metrics.ts";
import type { TurnStep } from "../../turn/domain/model/turn-step.ts";

export type TurnCommit = {
  trigger: Message;
  agent: AgentId;
  output: string;
  toolCalls: ToolCall[];
  outgoing: NewMessage[];
  /** Audit rows still to write; empty when they were written as they happened. */
  audit?: AuditEntry[];
  /** Model calls and tool calls, stored with the turn (ADR 0045). */
  steps?: TurnStep[];
  /** What the turn used (ADR 0053). */
  metrics?: TurnMetrics;
  /** Of `metrics.costUsd`, what failed runs already charged to the task (ADR 0192). */
  chargedUsd?: number;
  /** Questions to the human the turn asked (ADR 0055). */
  questions?: NewQuestion[];
  /** Task changes the turn asked for (ADR 0065). */
  taskOps?: TaskChange[];
};

export class CommitTurnCommand {
  constructor(readonly turn: TurnCommit) {}
}
