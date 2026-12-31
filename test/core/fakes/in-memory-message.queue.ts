import type { AgentId } from "../../../src/core/agent/domain/model/agent-id.ts";
import type { Envelope } from "../../../src/core/domain/message.ts";
import type {
  MessageQueue,
  StoredMessage,
} from "../../../src/ports/store/queue.ts";
import type { ThreadQueries } from "../../../src/ports/store/thread.ts";
import { aMessage } from "./a-message.ts";

/** The queue and the thread's messages; `get` returns the stored row itself. */
export class InMemoryMessageQueue
  implements
    Pick<
      MessageQueue,
      "maxAttempts" | "enqueue" | "get" | "fail" | "cancelThread"
    >,
    Pick<ThreadQueries, "threadMessages">
{
  readonly maxAttempts = 3;
  readonly messages: StoredMessage[] = [];

  enqueue(msg: Omit<Envelope, "id" | "createdAt">): Envelope {
    const stored = aMessage({ ...msg, id: `m${this.messages.length}` });
    this.messages.push(stored);
    return { ...stored };
  }

  get(id: string): StoredMessage | null {
    return this.messages.find((m) => m.id === id) ?? null;
  }

  fail(id: string, reason: string): void {
    const message = this.get(id);
    if (message) {
      Object.assign(message, { status: "failed", lastError: reason });
    }
  }

  cancelThread(thread: string, reason: string, to?: AgentId): string[] {
    const hit = this.messages.filter(
      (m) =>
        m.thread === thread &&
        (m.status === "queued" || m.status === "claimed") &&
        (to === undefined || m.to === to),
    );
    for (const m of hit) this.fail(m.id, reason);
    return hit.map((m) => m.id);
  }

  threadMessages(thread: string): StoredMessage[] {
    return this.messages.filter((m) => m.thread === thread);
  }
}
