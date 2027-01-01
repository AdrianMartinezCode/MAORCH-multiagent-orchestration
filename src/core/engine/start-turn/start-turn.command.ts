import type { Message } from "../../message/domain/model/message.ts";

export class StartTurnCommand {
  constructor(readonly message: Message) {}
}
