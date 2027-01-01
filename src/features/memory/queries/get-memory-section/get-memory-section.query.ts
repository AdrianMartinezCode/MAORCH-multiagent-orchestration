import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";
import type { Task } from "../../../../core/task/domain/model/task.ts";

export class GetMemorySectionQuery {
  constructor(
    readonly agent: AgentSpec,
    /**
     * The trigger thread's task, or null when the thread has none. The whole
     * turn is null outside a turn, which means no project.
     */
    readonly turn: { readonly task: Task | null } | null,
    readonly memoryRoot: string,
  ) {}
}
