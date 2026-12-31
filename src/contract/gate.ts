// What the page reads of the gate (ADR 0153): the gate's own types, and the
// decision and the settings as /api/gate/* serves them.

import type { GateLayer } from "../core/gate/domain/model/gate-result.ts";
import type { Answer, D } from "../core/gate/domain/model/gate-trace.ts";
import type { TraceSettings } from "../core/gate/domain/model/trace-settings.ts";

export type {
  ActionError,
  Explanation,
  Matrix,
} from "../core/gate/domain/model/explanation.ts";
export type { GateLayer } from "../core/gate/domain/model/gate-result.ts";
export type {
  Answer,
  Candidate,
  ClauseRef,
  D,
  FactGroup,
  LayerStep,
  Origin,
  Port,
  StepName,
  Strength,
  Trace,
  TraceNode,
} from "../core/gate/domain/model/gate-trace.ts";
export type {
  Affected,
  Entity,
  EntitySummary,
  RulesVersion,
} from "../core/gate/domain/model/rule-entity.ts";
export type {
  Mode,
  TraceSettings,
} from "../core/gate/domain/model/trace-settings.ts";

/** GET /api/settings/gate-traces: the setting, and what the store holds. */
export type TraceSettingsView = TraceSettings & {
  stats: {
    tracesBytes: number;
    traces: number;
    maxBytes: number;
    maxDays: number;
  };
};

export type Decision = {
  /** The audit seq. */
  id: number;
  at: string;
  agent: string;
  threadId: string | null;
  messageId: string | null;
  actionKind: string;
  /** A `writeq` term; the action kind when the decision stored none (older rows). */
  action: string;
  decision: D;
  rule: string;
  /** null for rows from before the gate kept its detail. */
  base: Answer | null;
  layer: GateLayer | null;
  facts: string[];
  rulesVersion: string | null;
  traced: boolean;
};

export type DecisionPage = { decisions: Decision[]; next?: number };
