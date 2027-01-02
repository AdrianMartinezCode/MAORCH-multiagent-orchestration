import type { UseCase } from "../../../shared/use-case.ts";
import type { StoredMessage } from "../../domain/model/message.ts";
import type { ReadConversationQuery } from "../../queries/read-conversation/read-conversation.query.ts";

/** The messages between two agents in a thread, both directions. */
export interface ReadConversationPort
  extends UseCase<ReadConversationQuery, StoredMessage[]> {}
