import type { AgentId } from "../../agent/domain/model/agent-id.ts";
import type { Task } from "../../task/domain/model/task.ts";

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
    /** The task it acts in, when that is not stored yet. */
    readonly opens?: Task,
  ) {}
}
