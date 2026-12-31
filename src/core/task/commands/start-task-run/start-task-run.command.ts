import type { Message } from "../../../message/domain/model/message.ts";

export class StartTaskRunCommand {
  constructor(readonly message: Message) {}
}
