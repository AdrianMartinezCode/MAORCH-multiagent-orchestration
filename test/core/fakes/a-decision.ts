import type { DecisionRecord } from "../../../src/core/gate/domain/model/decision-record.ts";
import type { Trace } from "../../../src/core/gate/domain/model/gate-trace.ts";

/** An allowed message from `boss`, with its action term kept. */
export function aDecision(over: Partial<DecisionRecord> = {}): DecisionRecord {
  return {
    id: 1,
    at: "2026-01-01T00:00:00.000Z",
    agent: "boss",
    threadId: null,
    messageId: null,
    kind: "send_message",
    term: "send_message(worker)",
    decision: "allow",
    rule: "can_message/2",
    base: null,
    layer: null,
    facts: [],
    rulesVersion: "v1",
    traceId: null,
    ...over,
  };
}

/** An empty trace of rules version `v1`. */
export function aTrace(over: Partial<Trace> = {}): Trace {
  return {
    rulesVersion: "v1",
    steps: [],
    facts: { decision: [], agent: [] },
    root: {
      id: 0,
      kind: "goal",
      goal: "decide",
      ports: ["call", "exit"],
      result: "matched",
      children: [],
    },
    nodeCount: 1,
    ...over,
  };
}
