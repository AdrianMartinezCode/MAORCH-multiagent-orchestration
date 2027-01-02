import type { NewMessage } from "../../domain/model/message.ts";

export class SendMessageCommand {
  constructor(readonly message: NewMessage) {}
}
