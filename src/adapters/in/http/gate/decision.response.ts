// A decision as the page sees it (ADR 0153).
import type { Decision } from "../../../../contract/gate.ts";
import type { DecisionRecord } from "../../../../core/gate/domain/model/decision-record.ts";

export type DecisionResponse = Decision;

export function decisionResponse(r: DecisionRecord): DecisionResponse {
  return {
    id: r.id,
    at: r.at,
    agent: r.agent,
    threadId: r.threadId,
    messageId: r.messageId,
    actionKind: r.kind,
    action: r.term ?? r.kind,
    decision: r.decision,
    rule: r.rule,
    base: r.base,
    layer: r.layer,
    facts: r.facts,
    rulesVersion: r.rulesVersion,
    traced: r.traceId !== null,
  };
}
