// The gate's decisions as they are kept (ADR 0153).

import type { GateDecision, GateLayer } from "./gate-result.ts";
import type { Trace } from "./gate-trace.ts";
import type { Mode } from "./trace-settings.ts";

/** Newest first; `next` is the cursor for the page after, when there is one. */
export type DecisionPage = { rows: DecisionRecord[]; next?: number };

/** A decision's trace, or the agent's recording mode when none is kept. */
export type DecisionTrace =
  | { kind: "recorded"; trace: Trace & { decisionId: number } }
  | { kind: "not_recorded"; mode: Mode };

/** One audited gate decision as stored; older rows lack the detail columns. */
export type DecisionRecord = {
  id: number;
  at: string;
  agent: string;
  threadId: string | null;
  messageId: string | null;
  kind: string;
  /** The action as a `writeq` term; null for rows from before it was kept. */
  term: string | null;
  decision: GateDecision;
  rule: string;
  base: { decision: GateDecision; rule: string } | null;
  layer: GateLayer | null;
  facts: string[];
  rulesVersion: string | null;
  traceId: number | null;
};

export type DecisionFilter = {
  agent?: string;
  thread?: string;
  decisions?: GateDecision[];
  rule?: string;
  layer?: GateLayer;
  /** Rows with a seq below this one. */
  before?: number;
  limit: number;
};
