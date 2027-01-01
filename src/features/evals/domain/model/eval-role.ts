// The keys of an agent's spec that give it a part in evals (ADR 0162 §3, §5).
import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";

/** The profile an agent without `eval_profile:` gets (ADR 0162 §3). */
export const DEFAULT_PROFILE = "default";

/** A spec with the keys this feature sets. */
export type EvalSpec = AgentSpec & {
  evalProfile?: string;
  judgesEvals?: boolean;
  runsEvals?: string;
  labelsEvals?: boolean;
};

/** Whether the agent has `labels_evals: true`. */
export const labelsEvals = (spec: AgentSpec): boolean =>
  (spec as EvalSpec).labelsEvals === true;

/** The agent's profile name: its `eval_profile:`, else `default`. */
export const profileOf = (spec: AgentSpec): string =>
  (spec as EvalSpec).evalProfile ?? DEFAULT_PROFILE;
