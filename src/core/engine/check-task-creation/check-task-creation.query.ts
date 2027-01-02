import type { AgentId } from "../../agent/domain/model/agent-id.ts";

export class CheckTaskCreationQuery {
  constructor(
    /** The agent that would create the task. */
    readonly agent: AgentId,
    /** The task it acts in. */
    readonly taskId: string,
    /** An agent id, or `team:<id>`. */
    readonly to: string,
    readonly input: string,
    readonly workspace?: string,
  ) {}
}
