import { ThreadNotFoundError } from "../../domain/errors/thread-not-found.error.ts";
import type { StoredMessage } from "../../domain/model/message.ts";
import type { ReadThreadMessagesPort } from "../../ports/in/read-thread-messages.port.ts";
import type { ThreadReader } from "../../ports/out/thread.reader.ts";
import type { ReadThreadMessagesQuery } from "./read-thread-messages.query.ts";

export class ReadThreadMessagesUseCase implements ReadThreadMessagesPort {
  constructor(private readonly threads: Pick<ThreadReader, "threadMessages">) {}

  execute({ thread }: ReadThreadMessagesQuery): StoredMessage[] {
    const messages = this.threads.threadMessages(thread);
    if (messages.length === 0) throw new ThreadNotFoundError(thread);
    return messages;
  }
}
