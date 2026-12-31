import type { Envelope } from "../../../domain/message.ts";

export class FailTaskRunCommand {
  constructor(
    readonly message: Envelope,
    readonly status: "released" | "failed" | "cancelled",
    readonly error: string,
    /** The runner's timer stopped the turn (ADR 0116). */
    readonly timedOut?: boolean,
  ) {}
}
