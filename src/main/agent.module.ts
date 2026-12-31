// The agents' use cases, built by hand over the definitions (ADR 0206).

import type { ListAgentsPort } from "../core/agent/ports/in/list-agents.port.ts";
import type { ResolveTaskTargetPort } from "../core/agent/ports/in/resolve-task-target.port.ts";
import { ListAgentsUseCase } from "../core/agent/queries/list-agents/list-agents.use-case.ts";
import { ResolveTaskTargetUseCase } from "../core/agent/queries/resolve-task-target/resolve-task-target.use-case.ts";
import type { Definitions } from "../ports/definitions.ts";

export function agentModule({ definitions }: { definitions: Definitions }): {
  listAgents: ListAgentsPort;
  resolveTaskTarget: ResolveTaskTargetPort;
} {
  return {
    listAgents: new ListAgentsUseCase(definitions),
    resolveTaskTarget: new ResolveTaskTargetUseCase(definitions),
  };
}
