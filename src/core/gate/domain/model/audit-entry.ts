import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import type { Action, FeatureAction } from "./action.ts";
import {
  auditDetail,
  type GateDecision,
  type GateDetail,
  type GateResult,
} from "./gate-result.ts";

/**
 * One gate decision, written by the loop for every action it checks. The
 * fields of `GateDetail` ride along when the gate recorded them; the trace is
 * stored in its own table with the row (ADR 0153).
 */
export type AuditEntry = {
  agent: AgentId | "human";
  action: string; // Action["kind"]
  args: Record<string, unknown>;
  decision: GateDecision;
  rule: string;
  messageId?: string; // the message whose turn produced this action
} & Partial<GateDetail>;

/** How approvals and audit name a call. */
export type AuditLabel = Pick<AuditEntry, "action" | "args">;

/** The label of an action that has no other name: its kind and arguments. */
export function actionLabel(action: Action | FeatureAction): AuditLabel {
  const { kind, ...args } = action;
  return { action: kind, args };
}

/** The row for one decision. */
export function auditEntry(
  agent: AuditEntry["agent"],
  label: AuditLabel,
  result: GateResult,
  messageId?: string,
): AuditEntry {
  return {
    agent,
    ...label,
    decision: result.decision,
    rule: result.rule,
    ...(messageId !== undefined && { messageId }),
    ...auditDetail(result),
  };
}
