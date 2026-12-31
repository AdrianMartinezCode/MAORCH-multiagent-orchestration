import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import type { Envelope } from "../../../domain/message.ts";

export class SettleTaskRunCommand {
  constructor(
    readonly trigger: Envelope,
    readonly agent: AgentId,
    readonly output: string,
    /** What the turn cost; added to the task and every ancestor (ADR 0067). */
    readonly costUsd?: number,
  ) {}
}
