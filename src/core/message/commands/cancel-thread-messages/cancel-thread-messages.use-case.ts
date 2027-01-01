import type { CancelThreadMessagesPort } from "../../ports/in/cancel-thread-messages.port.ts";
import type { MessageQueue } from "../../ports/out/message.queue.ts";
import type { CancelThreadMessagesCommand } from "./cancel-thread-messages.command.ts";

/** Runs inside the caller's transaction and publishes nothing. */
export class CancelThreadMessagesUseCase implements CancelThreadMessagesPort {
  constructor(private readonly queue: Pick<MessageQueue, "cancelThread">) {}

  execute({ thread, reason, to }: CancelThreadMessagesCommand): string[] {
    return this.queue.cancelThread(thread, reason, to);
  }
}
