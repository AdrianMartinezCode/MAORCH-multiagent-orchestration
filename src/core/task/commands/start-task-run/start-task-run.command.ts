import type { Envelope } from "../../../domain/message.ts";

export class StartTaskRunCommand {
  constructor(readonly message: Envelope) {}
}
