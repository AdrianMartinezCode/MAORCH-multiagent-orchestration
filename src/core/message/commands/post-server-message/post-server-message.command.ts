import type { AgentId } from "../../../agent/domain/model/agent-id.ts";

export class PostServerMessageCommand {
  constructor(
    /** A task's thread. */
    readonly thread: string,
    /** The agent that reads it there. */
    readonly to: AgentId,
    readonly body: string,
  ) {}
}
