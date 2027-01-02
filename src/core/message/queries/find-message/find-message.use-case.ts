import type { StoredMessage } from "../../domain/model/message.ts";
import type { FindMessagePort } from "../../ports/in/find-message.port.ts";
import type { MessageQueue } from "../../ports/out/message.queue.ts";
import type { FindMessageQuery } from "./find-message.query.ts";

export class FindMessageUseCase implements FindMessagePort {
  constructor(private readonly queue: Pick<MessageQueue, "get">) {}

  execute({ id }: FindMessageQuery): StoredMessage | null {
    return this.queue.get(id);
  }
}
