// Shared types for iteration 1. Types only, no logic.
// Shapes follow docs/architecture.md; later iterations extend them rather than rename.

import type { AgentId, TeamId } from "../agent/domain/model/agent-id.ts";

/**
 * A message on the bus. Kept close to A2A shapes (ADR 0003).
 * Only "tell" is used in iteration 1; the full union is kept for later kinds.
 */
export type Envelope = {
  id: string;
  thread: string;
  from: AgentId | "human";
  to: AgentId; // topics (`topic:${string}`) are deferred
  kind: "tell" | "ask" | "reply" | "event" | "task";
  replyTo?: string;
  /** The message whose turn sent this one; absent for the human and outside events (ADR 0043). */
  cause?: string;
  /** The `team:<id>` it was addressed to; `to` is that team's lead (ADR 0096). */
  team?: TeamId;
  body: string; // markdown
  hops: number;
  createdAt: string; // ISO 8601
};

export type MessageStatus = "queued" | "claimed" | "done" | "failed";
