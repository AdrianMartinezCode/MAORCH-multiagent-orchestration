import type { FailMessagePort } from "../../ports/in/fail-message.port.ts";
import type { MessageQueue } from "../../ports/out/message.queue.ts";
import type { FailMessageCommand } from "./fail-message.command.ts";

/** Runs inside the caller's transaction and publishes nothing. */
export class FailMessageUseCase implements FailMessagePort {
  constructor(private readonly queue: Pick<MessageQueue, "fail">) {}

  execute({ id, reason }: FailMessageCommand): void {
    this.queue.fail(id, reason);
  }
}
