import type { AgentId } from "../../../src/core/agent/domain/model/agent-id.ts";
import type {
  Message,
  StoredMessage,
} from "../../../src/core/message/domain/model/message.ts";
import type { MessageQueue } from "../../../src/core/message/ports/out/message.queue.ts";
import type { ThreadReader } from "../../../src/core/message/ports/out/thread.reader.ts";
import { aMessage } from "./a-message.ts";

/** The queue and the thread's messages; `get` returns the stored row itself. */
export class InMemoryMessageQueue
  implements
    Pick<
      MessageQueue,
      "maxAttempts" | "enqueue" | "get" | "fail" | "cancelThread"
    >,
    Pick<ThreadReader, "threadMessages">
{
  readonly maxAttempts = 3;
  readonly messages: StoredMessage[] = [];

  enqueue(msg: Omit<Message, "id" | "createdAt">): Message {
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
