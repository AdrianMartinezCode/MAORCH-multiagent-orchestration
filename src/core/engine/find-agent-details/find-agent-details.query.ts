import type { AgentId } from "../../agent/domain/model/agent-id.ts";

export class FindAgentDetailsQuery {
  constructor(readonly id: AgentId) {}
}
