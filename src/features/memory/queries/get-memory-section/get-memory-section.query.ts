import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";

export class GetMemorySectionQuery {
  constructor(
    readonly agent: AgentSpec,
    /** The trigger's thread; null outside a turn, which means no project. */
    readonly thread: string | null,
    readonly memoryRoot: string,
  ) {}
}
