import type { AgentId } from "../../domain/model/agent-id.ts";

export class CheckAgentExistsQuery {
  constructor(readonly id: AgentId) {}
}
