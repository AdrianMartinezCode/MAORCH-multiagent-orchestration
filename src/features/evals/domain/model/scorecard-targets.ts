// The targets of a scorecards request, the profile each uses and what is wrong
// with the profiles (ADR 0162 §2).
import type { AgentSpec } from "../../../../core/agent/domain/model/agent-spec.ts";
import type { Team } from "../../../../core/agent/domain/model/team.ts";
import { AgentConfigError } from "../../../../core/shared/agent-config.error.ts";
import { ScorecardsError } from "../errors/scorecards.error.ts";
import { profileOf, teamProfileOf } from "./eval-role.ts";
import type { Profile } from "./profile.ts";
import type { ScorecardsView } from "./scorecard.ts";

export type ScorecardsRequest = {
  target?: string;
  /** Already normalised by `parseSince`. */
  since?: string | null;
  bucket?: string;
};

/** A target a scorecard is built for, with the folder its versions come from. */
export type ScorecardTarget = { target: string; profile: string; dir: string };

/**
 * The targets of a request: `query.target`, or every agent then every team.
 * Throws for a bad bucket or an unknown target.
 */
export function scorecardTargets(
  input: { specs: AgentSpec[]; teams: Team[] },
  query: ScorecardsRequest = {},
): ScorecardTarget[] {
  const { specs, teams } = input;
  if (query.bucket !== undefined && query.bucket !== "week") {
    throw new ScorecardsError(
      "bad_request",
      `bucket must be week, got '${query.bucket}'`,
    );
  }
  const targets = [
    ...[...specs]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((s) => ({
        target: s.id,
        profile: profileOf(s),
        dir: s.dir,
      })),
    ...[...teams]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((t) => ({
        target: `team:${t.id}`,
        profile: teamProfileOf(t),
        dir: t.dir,
      })),
  ];
  const wanted =
    query.target === undefined
      ? targets
      : targets.filter((t) => t.target === query.target);
  if (query.target !== undefined && wanted.length === 0) {
    throw new ScorecardsError(
      "not_found",
      `no agent or team '${query.target}'`,
    );
  }
  return wanted;
}

/**
 * One error per `agent.md` or `team.md` whose `eval_profile` (or its default)
 * names a profile that is not in `evals/profiles`. A plugin's agent resolves
 * against the core profiles too, since a plugin has none of its own yet.
 */
export function profileErrors(
  specs: AgentSpec[],
  teams: Team[],
  profiles: Profile[],
): AgentConfigError[] {
  const known = new Set(profiles.map((p) => p.name));
  const missing = (file: string, name: string): AgentConfigError[] =>
    known.has(name)
      ? []
      : [
          new AgentConfigError(
            file,
            "eval_profile",
            `no profile "${name}" in evals/profiles`,
          ),
        ];
  return [
    ...specs.flatMap((s) => missing(`${s.dir}/agent.md`, profileOf(s))),
    ...teams.flatMap((t) => missing(`${t.dir}/team.md`, teamProfileOf(t))),
  ];
}

/** The `problem` an `AgentConfigError` was built with: its message without the file and field. */
function problemOf(e: AgentConfigError): string {
  const prefix = `${e.file}: ${e.field ? `"${e.field}" ` : ""}`;
  return e.message.startsWith(prefix)
    ? e.message.slice(prefix.length)
    : e.message;
}

/** The errors of a view: the profile files that did not load, then the missing profiles. */
export function viewErrors(
  loadErrors: AgentConfigError[],
  specs: AgentSpec[],
  teams: Team[],
  profiles: Profile[],
): ScorecardsView["errors"] {
  return [...loadErrors, ...profileErrors(specs, teams, profiles)].map((e) => ({
    file: e.file,
    field: e.field,
    problem: problemOf(e),
  }));
}
