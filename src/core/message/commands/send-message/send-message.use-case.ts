import type { Clock } from "../../../shared/clock.ts";
import type { IdGenerator } from "../../../shared/id.generator.ts";
import { Message } from "../../domain/model/message.ts";
import type { SendMessagePort } from "../../ports/in/send-message.port.ts";
import type { MessageQueue } from "../../ports/out/message.queue.ts";
import type { SendMessageCommand } from "./send-message.command.ts";

/** Runs inside the sender's transaction and announces nothing. */
export class SendMessageUseCase implements SendMessagePort {
  constructor(
    private readonly queue: Pick<MessageQueue, "enqueue">,
    private readonly ids: Pick<IdGenerator, "uuid">,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ message }: SendMessageCommand): Message {
    const made = Message.create(message, {
      id: this.ids.uuid(),
      at: new Date(this.clock.now()).toISOString(),
    });
    this.queue.enqueue(made);
    return made;
  }
}
