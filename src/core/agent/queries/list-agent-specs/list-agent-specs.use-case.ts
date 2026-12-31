import type { AgentSpec } from "../../domain/model/agent-spec.ts";
import type { ListAgentSpecsPort } from "../../ports/in/list-agent-specs.port.ts";
import type { AgentRepository } from "../../ports/out/agent.repository.ts";
import type { ListAgentSpecsQuery } from "./list-agent-specs.query.ts";

export class ListAgentSpecsUseCase implements ListAgentSpecsPort {
  constructor(private readonly agents: Pick<AgentRepository, "all">) {}

  execute({ workspace }: ListAgentSpecsQuery): AgentSpec[] {
    return this.agents.all(workspace);
  }
}
