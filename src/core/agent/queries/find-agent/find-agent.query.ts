import type { AgentId } from "../../domain/model/agent-id.ts";

export class FindAgentQuery {
  constructor(readonly id: AgentId) {}
}
