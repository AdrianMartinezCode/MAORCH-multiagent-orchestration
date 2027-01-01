// The keys of an agent's or a team's spec that give it a part in evals
// (ADR 0162 §3, §5).
import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";
import type { Team } from "../../../../core/agent/domain/model/team.ts";

/** The profile an agent without `eval_profile:` gets (ADR 0162 §3). */
export const DEFAULT_PROFILE = "default";

/** The profile a team without `eval_profile:` gets. */
export const DEFAULT_TEAM_PROFILE = "team";

/** The team's profile name: its `eval_profile:`, else `team`. */
export const teamProfileOf = (team: Pick<Team, "fields">): string => {
  const name = team.fields?.evalProfile;
  return typeof name === "string" ? name : DEFAULT_TEAM_PROFILE;
};

/** A spec with the keys this feature sets. */
export type EvalSpec = AgentSpec & {
  evalProfile?: string;
  judgesEvals?: boolean;
  runsEvals?: string;
  labelsEvals?: boolean;
};

/** The roles of the evals team's agents (`runs_evals`, ADR 0162 §6). */
export const EVAL_ROLES = ["lead", "designer", "auditor"] as const;
export type EvalRole = (typeof EVAL_ROLES)[number];

/** Whether the agent has `judges_evals: true`. */
export const judgesEvals = (spec: AgentSpec): boolean =>
  (spec as EvalSpec).judgesEvals === true;

/** The agent's `runs_evals` role; null when unset or not one of the roles. */
export const runsEvals = (spec: AgentSpec): EvalRole | null => {
  const role = (spec as EvalSpec).runsEvals;
  return EVAL_ROLES.find((r) => r === role) ?? null;
};

/** Whether the agent has `labels_evals: true`. */
export const labelsEvals = (spec: AgentSpec): boolean =>
  (spec as EvalSpec).labelsEvals === true;

/** The agent's profile name: its `eval_profile:`, else `default`. */
export const profileOf = (spec: AgentSpec): string =>
  (spec as EvalSpec).evalProfile ?? DEFAULT_PROFILE;
