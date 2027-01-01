// /api/gate/* and /api/settings/gate-traces (ADR 0153): the gate's decisions,
// their traces, the rules browser, and the read-only explain, re-evaluate and
// matrix. Only the settings PUT writes; the access rules are auth.ts's.
import type { Context, Hono } from "hono";
import type { ChangeTraceSettingsPort } from "../../../../core/gate/ports/in/change-trace-settings.port.ts";
import type { CompareActionsPort } from "../../../../core/gate/ports/in/compare-actions.port.ts";
import type { ExplainActionPort } from "../../../../core/gate/ports/in/explain-action.port.ts";
import type { FindAffectedAgentsPort } from "../../../../core/gate/ports/in/find-affected-agents.port.ts";
import type { FindDecisionPort } from "../../../../core/gate/ports/in/find-decision.port.ts";
import type { FindRuleEntityPort } from "../../../../core/gate/ports/in/find-rule-entity.port.ts";
import type { GetTraceSettingsPort } from "../../../../core/gate/ports/in/get-trace-settings.port.ts";
import type { ListDecisionsPort } from "../../../../core/gate/ports/in/list-decisions.port.ts";
import type { ListLogPort } from "../../../../core/gate/ports/in/list-log.port.ts";
import type { ListRulesPort } from "../../../../core/gate/ports/in/list-rules.port.ts";
import type { ReadDecisionTracePort } from "../../../../core/gate/ports/in/read-decision-trace.port.ts";
import type { ReevaluateDecisionPort } from "../../../../core/gate/ports/in/reevaluate-decision.port.ts";
import { changeTraceSettingsRoute } from "./change-trace-settings.route.ts";
import { compareActionsRoute } from "./compare-actions.route.ts";
import { explainActionRoute } from "./explain-action.route.ts";
import { findAffectedAgentsRoute } from "./find-affected-agents.route.ts";
import { findDecisionRoute } from "./find-decision.route.ts";
import { findRuleEntityRoute } from "./find-rule-entity.route.ts";
import { getTraceSettingsRoute } from "./get-trace-settings.route.ts";
import { listDecisionsRoute } from "./list-decisions.route.ts";
import { listLogRoute } from "./list-log.route.ts";
import { listRulesRoute } from "./list-rules.route.ts";
import { readDecisionTraceRoute } from "./read-decision-trace.route.ts";
import { reevaluateDecisionRoute } from "./reevaluate-decision.route.ts";

export type GatePorts = {
  /** Messages, gate decisions and turns, as `GET /api/log` shows them. */
  listLog: ListLogPort;
  listDecisions: ListDecisionsPort;
  findDecision: FindDecisionPort;
  readDecisionTrace: ReadDecisionTracePort;
  getTraceSettings: GetTraceSettingsPort;
  changeTraceSettings: ChangeTraceSettingsPort;
  /** Left out without the engine. */
  rules?: {
    explainAction: ExplainActionPort;
    compareActions: CompareActionsPort;
    listRules: ListRulesPort;
    findRuleEntity: FindRuleEntityPort;
    findAffectedAgents: FindAffectedAgentsPort;
    reevaluateDecision: ReevaluateDecisionPort;
  };
};

/** The routes that need the engine, for a server without one. */
function unavailableRoutes(app: Hono): void {
  const noEngine = (c: Context) =>
    c.json({ error: "unavailable", message: "no gate engine here" }, 503);
  app.post("/api/gate/decisions/:id/reevaluate", noEngine);
  app.post("/api/gate/explain", noEngine);
  app.get("/api/gate/rules", noEngine);
  app.get("/api/gate/rules/affected", noEngine);
  app.get("/api/gate/rules/:entity", noEngine);
  app.post("/api/gate/matrix", noEngine);
}

export function gateRoutes(app: Hono, gate: GatePorts): void {
  listLogRoute(app, gate.listLog);
  listDecisionsRoute(app, gate.listDecisions);
  findDecisionRoute(app, gate.findDecision);
  readDecisionTraceRoute(app, gate.readDecisionTrace);
  const { rules } = gate;
  if (rules) {
    reevaluateDecisionRoute(app, rules.reevaluateDecision);
    explainActionRoute(app, rules.explainAction);
    listRulesRoute(app, rules.listRules);
    // Before `/rules/:entity`, which would take "affected" for an entity.
    findAffectedAgentsRoute(app, rules.findAffectedAgents);
    findRuleEntityRoute(app, rules.findRuleEntity);
    compareActionsRoute(app, rules.compareActions);
  } else {
    unavailableRoutes(app);
  }
  getTraceSettingsRoute(app, gate.getTraceSettings);
  changeTraceSettingsRoute(app, gate.changeTraceSettings);
}
