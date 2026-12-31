import type { AgentSpec } from "../../domain/model/agent-spec.ts";
import type { FindAgentPort } from "../../ports/in/find-agent.port.ts";
import type { AgentRepository } from "../../ports/out/agent.repository.ts";
import type { FindAgentQuery } from "./find-agent.query.ts";

export class FindAgentUseCase implements FindAgentPort {
  constructor(private readonly agents: Pick<AgentRepository, "find">) {}

  execute({ id }: FindAgentQuery): AgentSpec | null {
    return this.agents.find(id);
  }
}
