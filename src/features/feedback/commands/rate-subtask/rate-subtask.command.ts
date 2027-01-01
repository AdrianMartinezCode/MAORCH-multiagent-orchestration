import type { AgentId } from "../../../../core/agent/domain/model/agent-id.ts";

export class RateSubtaskCommand {
  constructor(
    /** The rating agent. */
    readonly by: AgentId,
    /** The agent's current task: only its direct subtasks are rated. */
    readonly currentTask: string,
    readonly taskId: string,
    readonly given: {
      rating: unknown;
      categories?: unknown;
      comment?: unknown;
      expected?: unknown;
    },
  ) {}
}
