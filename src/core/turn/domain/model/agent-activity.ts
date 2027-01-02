import type { AuditEntry } from "../../../gate/domain/model/audit-entry.ts";
import type { StoredMessage } from "../../../message/domain/model/message.ts";
import type { TurnMetrics } from "./turn-metrics.ts";

export type SessionInfo = {
  readonly thread: string;
  readonly sessionId: string;
  readonly promptHash: string | null;
  readonly updatedAt: string;
};

/** A committed turn with what started it and what it did. */
export type TurnDetail = {
  readonly messageId: string;
  readonly thread: string;
  /** Who sent the message the turn delivered. */
  readonly from: string;
  readonly trigger: string;
  readonly output: string;
  readonly at: string;
  /** How many steps the turn stored; the page loads them on demand. */
  readonly stepCount: number;
  readonly audit: AuditEntry[];
  /** What the turn used (ADR 0053); absent for turns from before metrics were kept. */
  readonly metrics?: TurnMetrics;
};

/** What the store knows about one agent (ADR 0045). */
export type AgentActivity = {
  readonly sessions: SessionInfo[];
  /** Messages to the agent still queued or being worked on, oldest first. */
  readonly pending: StoredMessage[];
  /** The agent's last turns, newest first. */
  readonly turns: TurnDetail[];
};
