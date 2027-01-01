import type { AgentSpec } from "../../../agent/domain/model/agent-spec.ts";

/** What the rules are given about an agent; needs no engine. */
export interface AgentRuleReader {
  /** The facts its spec gives the gate, one text line each. */
  facts(spec: AgentSpec): string[];
  /** The files every decision consults; none without a readable rules folder. */
  files(): string[];
}
