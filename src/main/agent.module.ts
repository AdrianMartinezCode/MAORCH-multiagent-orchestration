// The agents' use cases, built by hand over their repositories (ADR 0206).

import type { ListAgentsPort } from "../core/agent/ports/in/list-agents.port.ts";
import type { ResolveTaskTargetPort } from "../core/agent/ports/in/resolve-task-target.port.ts";
import type { AgentRepository } from "../core/agent/ports/out/agent.repository.ts";
import type { TeamRepository } from "../core/agent/ports/out/team.repository.ts";
import { ListAgentsUseCase } from "../core/agent/queries/list-agents/list-agents.use-case.ts";
import { ResolveAddressUseCase } from "../core/agent/queries/resolve-address/resolve-address.use-case.ts";
import { ResolveTaskTargetUseCase } from "../core/agent/queries/resolve-task-target/resolve-task-target.use-case.ts";

export function agentModule({
  agents,
  teams,
}: {
  agents: AgentRepository;
  teams: TeamRepository;
}): {
  listAgents: ListAgentsPort;
  resolveTaskTarget: ResolveTaskTargetPort;
} {
  return {
    listAgents: new ListAgentsUseCase(agents),
    resolveTaskTarget: new ResolveTaskTargetUseCase(
      agents,
      new ResolveAddressUseCase(teams),
    ),
  };
}
