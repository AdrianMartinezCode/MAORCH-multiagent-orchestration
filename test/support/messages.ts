import { systemIds } from "../../src/adapters/out/system/ids.ts";
import { systemClock } from "../../src/adapters/out/system/system-clock.ts";
import { SendMessageCommand } from "../../src/core/message/commands/send-message/send-message.command.ts";
import { SendMessageUseCase } from "../../src/core/message/commands/send-message/send-message.use-case.ts";
import type {
  Message,
  NewMessage,
} from "../../src/core/message/domain/model/message.ts";
import type { MessageQueue } from "../../src/core/message/ports/out/message.queue.ts";

/** Puts a message in the queue, as `send-message` does. */
export function enqueue(
  queue: Pick<MessageQueue, "enqueue">,
  message: NewMessage,
): Message {
  return new SendMessageUseCase(queue, systemIds, systemClock).execute(
    new SendMessageCommand(message),
  );
}
