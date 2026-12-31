import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import type { TurnMetrics } from "../../domain/model/turn-metrics.ts";
import type { TurnStep } from "../../domain/model/turn-step.ts";
import type { AuditEntry } from "../../../gate/domain/model/audit-entry.ts";
import type { StoredMessage } from "../../../message/domain/model/message.ts";

export type SessionInfo = {
  thread: string;
  sessionId: string;
  promptHash: string | null;
  updatedAt: string;
};

/** A committed turn with what started it and what it did. */
export type TurnDetail = {
  messageId: string;
  thread: string;
  /** Who sent the message the turn delivered. */
  from: string;
  trigger: string;
  output: string;
  at: string;
  /** How many steps the turn stored; the page loads them on demand. */
  stepCount: number;
  audit: AuditEntry[];
  /** What the turn used (ADR 0053); absent for turns from before metrics were kept. */
  metrics?: TurnMetrics;
};

/** What the store knows about one agent (ADR 0045). */
export type AgentActivity = {
  sessions: SessionInfo[];
  /** Messages to the agent still queued or being worked on, oldest first. */
  pending: StoredMessage[];
  /** The agent's last turns, newest first. */
  turns: TurnDetail[];
};

export interface AgentDetailsQueries {
  /** Sessions, pending messages and recent turns of one agent (ADR 0045). */
  activity(agent: AgentId, turnLimit?: number): AgentActivity;
  /** The steps of one turn of the agent, or undefined when the message is not a turn of that agent. */
  turnSteps(agent: AgentId, messageId: string): TurnStep[] | undefined;
}
