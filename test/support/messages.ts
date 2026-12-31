import type { Message } from "../../src/core/message/domain/model/message.ts";
import type { MessageQueue } from "../../src/core/message/ports/out/message.queue.ts";

/** Puts a message in the queue, as `send-message` does. */
export function enqueue(
  queue: Pick<MessageQueue, "enqueue">,
  message: Omit<Message, "id" | "createdAt">,
): Message {
  return queue.enqueue(message);
}
