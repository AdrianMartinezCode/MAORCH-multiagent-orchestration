import type { Message } from "../../domain/model/message.ts";

export class GetThreadContextQuery {
  /** Only the message's thread and hops are read. */
  constructor(readonly message: Pick<Message, "thread" | "hops">) {}
}
