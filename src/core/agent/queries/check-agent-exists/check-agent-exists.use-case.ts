import type { CheckAgentExistsPort } from "../../ports/in/check-agent-exists.port.ts";
import type { AgentRepository } from "../../ports/out/agent.repository.ts";
import type { CheckAgentExistsQuery } from "./check-agent-exists.query.ts";

export class CheckAgentExistsUseCase implements CheckAgentExistsPort {
  constructor(private readonly agents: Pick<AgentRepository, "has">) {}

  execute({ id }: CheckAgentExistsQuery): boolean {
    return this.agents.has(id);
  }
}
