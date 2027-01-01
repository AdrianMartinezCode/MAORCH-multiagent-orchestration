import type { UseCase } from "../../../shared/use-case.ts";
import type { StoredMessage } from "../../domain/model/message.ts";
import type { ListThreadMessagesQuery } from "../../queries/list-thread-messages/list-thread-messages.query.ts";

/** The messages of a thread; empty for one that has none. */
export interface ListThreadMessagesPort
  extends UseCase<ListThreadMessagesQuery, StoredMessage[]> {}
