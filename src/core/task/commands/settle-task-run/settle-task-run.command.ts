import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import type { Message } from "../../../message/domain/model/message.ts";

export class SettleTaskRunCommand {
  constructor(
    readonly trigger: Message,
    readonly agent: AgentId,
    readonly output: string,
    /** What the turn cost; added to the task and every ancestor (ADR 0067). */
    readonly costUsd?: number,
  ) {}
}
