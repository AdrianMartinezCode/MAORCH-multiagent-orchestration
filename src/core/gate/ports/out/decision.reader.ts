import type {
  DecisionFilter,
  DecisionRecord,
} from "../../domain/model/decision-record.ts";

import type {
  GateDecision,
  GateLayer,
} from "../../domain/model/gate-result.ts";

/** What the gate pages read from the audit table (ADR 0153). */
export interface DecisionReader {
  /** Newest first; `next` is the cursor for the page after, when there is one. */
  list(filter: DecisionFilter): {
    rows: DecisionRecord[];
    next?: number;
  };
  find(id: number): DecisionRecord | null;
  /** The sha256 of each rules file of an audited version, if it was kept. */
  rulesFiles(hash: string): Record<string, string> | null;
  /** Decisions since `since` made by a team or agent rule named `rule`, by agent and decision. */
  changedBy(
    rule: string,
    since: string,
  ): Record<string, Partial<Record<GateDecision, number>>>;
}
