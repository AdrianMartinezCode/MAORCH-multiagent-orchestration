import type { AgentId, Envelope } from "../../../domain/types.ts";

export class SettleTaskRunCommand {
  constructor(
    readonly trigger: Envelope,
    readonly agent: AgentId,
    readonly output: string,
    /** What the turn cost; added to the task and every ancestor (ADR 0067). */
    readonly costUsd?: number,
  ) {}
}
