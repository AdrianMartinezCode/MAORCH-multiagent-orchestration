// The gate's use cases, built by hand (ADR 0206).

import { AuthorizeActionUseCase } from "../core/gate/commands/authorize-action/authorize-action.use-case.ts";
import { ChangeTraceSettingsUseCase } from "../core/gate/commands/change-trace-settings/change-trace-settings.use-case.ts";
import type { AuthorizeActionPort } from "../core/gate/ports/in/authorize-action.port.ts";
import type { ChangeTraceSettingsPort } from "../core/gate/ports/in/change-trace-settings.port.ts";
import type { CompareActionsPort } from "../core/gate/ports/in/compare-actions.port.ts";
import type { ExplainActionPort } from "../core/gate/ports/in/explain-action.port.ts";
import type { FindAffectedAgentsPort } from "../core/gate/ports/in/find-affected-agents.port.ts";
import type { FindDecisionPort } from "../core/gate/ports/in/find-decision.port.ts";
import type { FindRuleEntityPort } from "../core/gate/ports/in/find-rule-entity.port.ts";
import type { GetAgentRulesPort } from "../core/gate/ports/in/get-agent-rules.port.ts";
import type { GetTraceSettingsPort } from "../core/gate/ports/in/get-trace-settings.port.ts";
import type { ListDecisionsPort } from "../core/gate/ports/in/list-decisions.port.ts";
import type { ListReachableAgentsPort } from "../core/gate/ports/in/list-reachable-agents.port.ts";
import type { ListRulesPort } from "../core/gate/ports/in/list-rules.port.ts";
import type { ReadDecisionTracePort } from "../core/gate/ports/in/read-decision-trace.port.ts";
import type { ReevaluateDecisionPort } from "../core/gate/ports/in/reevaluate-decision.port.ts";
import type { ActionPolicy } from "../core/gate/ports/out/action.policy.ts";
import type { AgentRuleReader } from "../core/gate/ports/out/agent-rule.reader.ts";
import type { AuditLog } from "../core/gate/ports/out/audit.log.ts";
import type { ExplainedActionPolicy } from "../core/gate/ports/out/explained-action.policy.ts";
import type { ReachReader } from "../core/gate/ports/out/reach.reader.ts";
import type { RuleReader } from "../core/gate/ports/out/rule.reader.ts";
import { CompareActionsUseCase } from "../core/gate/queries/compare-actions/compare-actions.use-case.ts";
import { ExplainActionUseCase } from "../core/gate/queries/explain-action/explain-action.use-case.ts";
import { FindAffectedAgentsUseCase } from "../core/gate/queries/find-affected-agents/find-affected-agents.use-case.ts";
import { FindDecisionUseCase } from "../core/gate/queries/find-decision/find-decision.use-case.ts";
import { FindRuleEntityUseCase } from "../core/gate/queries/find-rule-entity/find-rule-entity.use-case.ts";
import { GetAgentRulesUseCase } from "../core/gate/queries/get-agent-rules/get-agent-rules.use-case.ts";
import { GetTraceSettingsUseCase } from "../core/gate/queries/get-trace-settings/get-trace-settings.use-case.ts";
import { ListDecisionsUseCase } from "../core/gate/queries/list-decisions/list-decisions.use-case.ts";
import { ListReachableAgentsUseCase } from "../core/gate/queries/list-reachable-agents/list-reachable-agents.use-case.ts";
import { ListRulesUseCase } from "../core/gate/queries/list-rules/list-rules.use-case.ts";
import { ReadDecisionTraceUseCase } from "../core/gate/queries/read-decision-trace/read-decision-trace.use-case.ts";
import { ReevaluateDecisionUseCase } from "../core/gate/queries/reevaluate-decision/reevaluate-decision.use-case.ts";
import type { Clock } from "../ports/clock.ts";
import type { Repositories } from "../ports/store/store.ts";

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

/** The questions only a server with the engine can answer. */
export type GateRuleQueries = {
  explainAction: ExplainActionPort;
  compareActions: CompareActionsPort;
  listRules: ListRulesPort;
  findRuleEntity: FindRuleEntityPort;
  findAffectedAgents: FindAffectedAgentsPort;
  reevaluateDecision: ReevaluateDecisionPort;
};

export type GateQueriesModule = {
  listDecisions: ListDecisionsPort;
  findDecision: FindDecisionPort;
  readDecisionTrace: ReadDecisionTracePort;
  getTraceSettings: GetTraceSettingsPort;
  changeTraceSettings: ChangeTraceSettingsPort;
  /** Left out without the engine. */
  rules?: GateRuleQueries;
};

/** What reads the gate's records and rules, and changes its trace settings. */
export function gateQueriesModule({
  store,
  clock,
  engine,
}: {
  store: Pick<Repositories, "decisions" | "gateTraces" | "traceSettings">;
  clock: Pick<Clock, "now">;
  engine: { explained: ExplainedActionPolicy; rules: RuleReader } | null;
}): GateQueriesModule {
  const { decisions, gateTraces, traceSettings } = store;
  const base: GateQueriesModule = {
    listDecisions: new ListDecisionsUseCase(decisions),
    findDecision: new FindDecisionUseCase(decisions),
    readDecisionTrace: new ReadDecisionTraceUseCase(
      decisions,
      gateTraces,
      traceSettings,
    ),
    getTraceSettings: new GetTraceSettingsUseCase(traceSettings, gateTraces),
    changeTraceSettings: new ChangeTraceSettingsUseCase(
      traceSettings,
      engine?.rules ?? null,
    ),
  };
  if (!engine) return base;
  const { explained, rules } = engine;
  return {
    ...base,
    rules: {
      explainAction: new ExplainActionUseCase(explained),
      compareActions: new CompareActionsUseCase(explained),
      listRules: new ListRulesUseCase(rules),
      findRuleEntity: new FindRuleEntityUseCase(rules),
      findAffectedAgents: new FindAffectedAgentsUseCase(
        rules,
        decisions,
        clock,
      ),
      reevaluateDecision: new ReevaluateDecisionUseCase(
        decisions,
        explained,
        rules,
        clock,
      ),
    },
  };
}
