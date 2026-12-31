import { AgentEntry } from "../../domain/model/agent-entry.ts";
import type { ListAgentsPort } from "../../ports/in/list-agents.port.ts";
import type { AgentRepository } from "../../ports/out/agent.repository.ts";
import type { ListAgentsQuery } from "./list-agents.query.ts";

export class ListAgentsUseCase implements ListAgentsPort {
  constructor(private readonly agents: Pick<AgentRepository, "all">) {}

  execute({ caller, workspace }: ListAgentsQuery): AgentEntry[] {
    return this.agents.all(workspace).map((s) => AgentEntry.of(s, caller));
  }
}
