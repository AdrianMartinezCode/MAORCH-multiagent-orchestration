import type { Message } from "../../../message/domain/model/message.ts";

export class FailTaskRunCommand {
  constructor(
    readonly message: Message,
    readonly status: "released" | "failed" | "cancelled",
    readonly error: string,
    /** The runner's timer stopped the turn (ADR 0116). */
    readonly timedOut?: boolean,
  ) {}
}
