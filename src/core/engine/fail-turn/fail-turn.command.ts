import type { Message } from "../../message/domain/model/message.ts";

export class FailTurnCommand {
  constructor(
    readonly message: Message,
    readonly error: string,
  ) {}
}
