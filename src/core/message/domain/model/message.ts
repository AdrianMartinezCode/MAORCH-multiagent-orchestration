import type { AgentId, TeamId } from "../../../agent/domain/model/agent-id.ts";

/**
 * A message on the bus. Kept close to A2A shapes (ADR 0003).
 * Only "tell" is used in iteration 1; the full union is kept for later kinds.
 */
export type Message = {
  readonly id: string;
  readonly thread: string;
  readonly from: AgentId | "human";
  readonly to: AgentId; // topics (`topic:${string}`) are deferred
  readonly kind: "tell" | "ask" | "reply" | "event" | "task";
  readonly replyTo?: string;
  /** The message whose turn sent this one; absent for the human and outside events (ADR 0043). */
  readonly cause?: string;
  /** The `team:<id>` it was addressed to; `to` is that team's lead (ADR 0096). */
  readonly team?: TeamId;
  readonly body: string; // markdown
  readonly hops: number;
  readonly createdAt: string; // ISO 8601
};

/** What a sender gives of a new message. */
export type NewMessage = Omit<Message, "id" | "createdAt">;

export const Message = {
  /** Makes every new message. The id and the time are passed in. */
  create(message: NewMessage, { id, at }: { id: string; at: string }): Message {
    return { ...message, id, createdAt: at };
  },
};

export type MessageStatus = "queued" | "claimed" | "done" | "failed";

/** A message as stored, with its delivery state. */
export type StoredMessage = Message & {
  readonly status: MessageStatus;
  readonly attempts: number;
  readonly lastError?: string;
  /** The error of each released attempt, oldest first (ADR 0113). */
  readonly attemptErrors?: string[];
};

/** A queued or claimed message with when its state last changed (ADR 0117). */
export type ActiveMessage = StoredMessage & { readonly updatedAt: string };
