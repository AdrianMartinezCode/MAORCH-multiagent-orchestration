// The scorecards the route and the CLI show (ADR 0162 §2): which targets exist,
// which profile scores each, and a scorecard per target. Pure; the folders and
// git are read by the caller.

import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import type { Team } from "../../../core/agent/domain/model/team.ts";
import type { AgentConfigError } from "../../../core/shared/agent-config.error.ts";
import type { Profile } from "../domain/model/profile.ts";
import type { Scorecard, ScorecardsView } from "../domain/model/scorecard.ts";
import {
  type ScorecardsRequest,
  scorecardTargets,
  viewErrors,
} from "../domain/model/scorecard-targets.ts";
import type { VersionSource } from "../ports/versions.ts";
import {
  calibrationOf,
  type ScorecardReads,
  scorecardFor,
} from "./scorecard.ts";

export {
  type ScorecardsRequest as ScorecardsQuery,
  type ScorecardTarget,
  scorecardTargets,
} from "../domain/model/scorecard-targets.ts";
export { parseSince } from "../domain/model/since.ts";

/** What the scorecards are built from: the agents and teams, the profiles, the facts and the versions. */
export type ScorecardsInput = {
  specs: AgentSpec[];
  teams: Team[];
  profiles: Profile[];
  /** Profile files that did not load. */
  profileLoadErrors: AgentConfigError[];
  store: ScorecardReads;
  versions: VersionSource;
};

/** The scorecards of `query.target`, or of every agent and team; a target whose profile is missing is left out and named in `errors`. */
export function scorecardsView(
  input: ScorecardsInput,
  query: ScorecardsRequest = {},
): ScorecardsView {
  const { specs, teams, profiles, store, versions } = input;
  const wanted = scorecardTargets(input, query);
  const since = query.since ?? null;
  const byName = new Map(profiles.map((p) => [p.name, p]));
  // Calibration and the eval tasks do not depend on the target: read them once,
  // not per target.
  const calibration = calibrationOf(store);
  const evalTasks = store.evalTaskIds?.();
  const scorecards: Scorecard[] = [];
  for (const t of wanted) {
    const profile = byName.get(t.profile);
    if (!profile) continue;
    scorecards.push(
      scorecardFor(store, t.target, profile, {
        ...(since && { since }),
        ...(evalTasks && { evalTasks }),
        versions: versions.commits(t.dir, since ?? undefined),
        ...calibration,
      }),
    );
  }
  const errors = viewErrors(input.profileLoadErrors, specs, teams, profiles);
  return { since, bucket: "week", scorecards, errors };
}
