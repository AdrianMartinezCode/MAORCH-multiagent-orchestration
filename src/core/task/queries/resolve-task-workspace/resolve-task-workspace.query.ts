import type { AgentId } from "../../../agent/domain/model/agent-id.ts";

export class ResolveTaskWorkspaceQuery {
  constructor(
    /** The agent the task is for. */
    readonly agent: AgentId,
    /** The folder asked for, if any. */
    readonly workspace?: string,
  ) {}
}
