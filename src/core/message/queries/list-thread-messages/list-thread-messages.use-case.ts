import type { StoredMessage } from "../../domain/model/message.ts";
import type { ListThreadMessagesPort } from "../../ports/in/list-thread-messages.port.ts";
import type { ThreadReader } from "../../ports/out/thread.reader.ts";
import type { ListThreadMessagesQuery } from "./list-thread-messages.query.ts";

export class ListThreadMessagesUseCase implements ListThreadMessagesPort {
  constructor(private readonly threads: Pick<ThreadReader, "threadMessages">) {}

  execute({ thread }: ListThreadMessagesQuery): StoredMessage[] {
    return this.threads.threadMessages(thread);
  }
}
