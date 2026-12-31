import type { AgentId } from "../../domain/model/agent-id.ts";

export class FindAgentListingQuery {
  constructor(readonly id: AgentId) {}
}
