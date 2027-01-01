import type { Message } from "../../message/domain/model/message.ts";

export class ReleaseTurnCommand {
  constructor(
    readonly message: Message,
    readonly error: string,
    readonly timedOut = false,
  ) {}
}
