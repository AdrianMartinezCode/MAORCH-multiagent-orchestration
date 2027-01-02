import { ThreadNotFoundError } from "../../domain/errors/thread-not-found.error.ts";
import type { StoredMessage } from "../../domain/model/message.ts";
import { conversationMessages } from "../../domain/model/thread-graph.ts";
import type { ReadConversationPort } from "../../ports/in/read-conversation.port.ts";
import type { ThreadReader } from "../../ports/out/thread.reader.ts";
import type { ReadConversationQuery } from "./read-conversation.query.ts";

export class ReadConversationUseCase implements ReadConversationPort {
  constructor(private readonly threads: Pick<ThreadReader, "threadMessages">) {}

  execute({ thread, a, b }: ReadConversationQuery): StoredMessage[] {
    const messages = this.threads.threadMessages(thread);
    if (messages.length === 0) throw new ThreadNotFoundError(thread);
    return conversationMessages(messages, a, b);
  }
}
