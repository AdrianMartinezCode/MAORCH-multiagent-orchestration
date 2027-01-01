import { SendMessageUseCase } from "../../../src/core/message/commands/send-message/send-message.use-case.ts";
import type { MessageQueue } from "../../../src/core/message/ports/out/message.queue.ts";
import { aMessage } from "./a-message.ts";
import type { InMemoryMessageQueue } from "./in-memory-message.queue.ts";

/**
 * `send-message` over the fake queue: ids `m0`, `m1`, ... by place in the queue,
 * and `aMessage`'s time. `through` is what a test puts in front of the queue.
 */
export function sendMessageInto(
  queue: InMemoryMessageQueue,
  through: Pick<MessageQueue, "enqueue"> = queue,
): SendMessageUseCase {
  return new SendMessageUseCase(
    through,
    { uuid: () => `m${queue.messages.length}` },
    { now: () => Date.parse(aMessage().createdAt) },
  );
}
