import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import type { Team } from "../../../core/agent/domain/model/team.ts";
import type { Fact, FieldSpec } from "../../types.ts";
import {
  type EvalSpec,
  judgesEvals,
  labelsEvals,
  runsEvals,
} from "../domain/model/eval-role.ts";

export {
  DEFAULT_PROFILE,
  EVAL_ROLES,
  type EvalRole,
  type EvalSpec,
  judgesEvals,
  labelsEvals,
  profileOf,
  runsEvals,
} from "../domain/model/eval-role.ts";

/** The profile a team without `eval_profile:` gets. */
export const DEFAULT_TEAM_PROFILE = "team";

/** The evals profile an agent is scored by, in `agent.md` (ADR 0162 §3). */
export const EVAL_PROFILE: FieldSpec = {
  key: "eval_profile",
  type: "string",
  specKey: "evalProfile",
};

/** The same key in `team.md`. */
export const EVAL_PROFILE_TEAM: FieldSpec = { ...EVAL_PROFILE };

/** Gets `get_eval_item` and reads the items judge tasks name (ADR 0162 §5). Core agents only. */
export const JUDGES_EVALS: FieldSpec = {
  key: "judges_evals",
  type: "boolean",
  specKey: "judgesEvals",
};

/** Gets `get_label_item` and `submit_label`: it labels judged items (L2). Core agents only. */
export const LABELS_EVALS: FieldSpec = {
  key: "labels_evals",
  type: "boolean",
  specKey: "labelsEvals",
};

/** Gets the evals team's tools, as one of its roles; the gate decides by role. Core agents only. */
export const RUNS_EVALS: FieldSpec = {
  key: "runs_evals",
  type: "string",
  specKey: "runsEvals",
};


/** `judges_evals(Agent)`, `runs_evals(Agent, Role)` and `labels_evals(Agent)` for the agents with the keys. */
export const evalsFacts = (spec: AgentSpec): Fact[] => {
  const role = runsEvals(spec);
  return [
    ...(judgesEvals(spec) ? [{ name: "judges_evals", args: [spec.id] }] : []),
    ...(role ? [{ name: "runs_evals", args: [spec.id, role] }] : []),
    ...(labelsEvals(spec) ? [{ name: "labels_evals", args: [spec.id] }] : []),
  ];
};

/** The team's profile name: its `eval_profile:`, else `team`. */
export const teamProfileOf = (team: Pick<Team, "fields">): string => {
  const name = team.fields?.evalProfile;
  return typeof name === "string" ? name : DEFAULT_TEAM_PROFILE;
};
