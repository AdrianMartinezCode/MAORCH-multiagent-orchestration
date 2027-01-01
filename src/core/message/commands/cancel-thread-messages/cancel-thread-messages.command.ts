import type { AgentId } from "../../../agent/domain/model/agent-id.ts";

export class CancelThreadMessagesCommand {
  constructor(
    readonly thread: string,
    /** Kept on each stopped message. */
    readonly reason: string,
    /** Only the messages addressed to this agent (ADR 0146). */
    readonly to?: AgentId,
  ) {}
}
