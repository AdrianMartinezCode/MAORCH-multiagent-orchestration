// The gate's use cases, built by hand (ADR 0206).

import { AuthorizeActionUseCase } from "../core/gate/commands/authorize-action/authorize-action.use-case.ts";
import type { AuthorizeActionPort } from "../core/gate/ports/in/authorize-action.port.ts";
import type { GetAgentRulesPort } from "../core/gate/ports/in/get-agent-rules.port.ts";
import type { ListReachableAgentsPort } from "../core/gate/ports/in/list-reachable-agents.port.ts";
import type { ActionPolicy } from "../core/gate/ports/out/action.policy.ts";
import type { AgentRuleReader } from "../core/gate/ports/out/agent-rule.reader.ts";
import type { AuditLog } from "../core/gate/ports/out/audit.log.ts";
import type { ExplainedActionPolicy } from "../core/gate/ports/out/explained-action.policy.ts";
import type { ReachReader } from "../core/gate/ports/out/reach.reader.ts";
import type { RuleReader } from "../core/gate/ports/out/rule.reader.ts";
import { GetAgentRulesUseCase } from "../core/gate/queries/get-agent-rules/get-agent-rules.use-case.ts";
import { ListReachableAgentsUseCase } from "../core/gate/queries/list-reachable-agents/list-reachable-agents.use-case.ts";

export function gateModule({
  gate,
  store,
}: {
  gate: ActionPolicy;
  store: Pick<AuditLog, "audit">;
}): { authorizeAction: AuthorizeActionPort } {
  return {
    authorizeAction: new AuthorizeActionUseCase(gate, store),
  };
}

/** What the agent routes ask the gate about its agents. */
export function agentGateModule({
  reachReader,
  agentRuleReader,
}: {
  reachReader: ReachReader;
  agentRuleReader: AgentRuleReader;
}): {
  listReachableAgents: ListReachableAgentsPort;
  getAgentRules: GetAgentRulesPort;
} {
  return {
    listReachableAgents: new ListReachableAgentsUseCase(reachReader),
    getAgentRules: new GetAgentRulesUseCase(agentRuleReader),
  };
}

/** Both ports as the one value the gate's routes and command take (until E6 slice 3). */
export function explainerOf(
  policy: ExplainedActionPolicy,
  reader: RuleReader,
): ExplainedActionPolicy & RuleReader {
  return {
    explain: (request) => policy.explain(request),
    compare: (request) => policy.compare(request),
    version: () => reader.version(),
    entities: () => reader.entities(),
    entity: (id) => reader.entity(id),
    affected: (query) => reader.affected(query),
    agentIds: () => reader.agentIds(),
  };
}
