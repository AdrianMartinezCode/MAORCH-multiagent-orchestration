import type { UseCase } from "../../../shared/use-case.ts";
import type { StoredMessage } from "../../domain/model/message.ts";
import type { ReadThreadMessagesQuery } from "../../queries/read-thread-messages/read-thread-messages.query.ts";

/**
 * Every message of a thread, oldest first. Throws ThreadNotFoundError for a
 * thread that has none; `ListThreadMessagesPort` gives an empty list instead.
 */
export interface ReadThreadMessagesPort
  extends UseCase<ReadThreadMessagesQuery, StoredMessage[]> {}
