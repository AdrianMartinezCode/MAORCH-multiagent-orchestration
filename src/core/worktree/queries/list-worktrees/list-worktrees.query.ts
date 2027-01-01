import type { AgentId } from "../../../agent/domain/model/agent-id.ts";

export class ListWorktreesQuery {
  /** Only this agent's instances; all without one. */
  constructor(readonly agent?: AgentId) {}
}
