import type { Message } from "../../domain/model/message.ts";

export class GetThreadContextQuery {
  constructor(readonly message: Message) {}
}
