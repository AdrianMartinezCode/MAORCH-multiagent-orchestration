// What a scorecard looks like on the wire (ADR 0162 §2), and how the facts of a
// target become one. The page, the CLI and the HTTP route share the types;
// src/contract/evals.ts re-exports them.
import {
  namesTeam,
  TEAM_PREFIX,
} from "../../../../core/agent/domain/model/team-address.ts";
import type { CalibrationBasis } from "./calibration.ts";
import { weekOf } from "./iso-week.ts";
import type { Profile } from "./profile.ts";
import type {
  SampledGrade,
  ScorecardFact,
  ScorecardScope,
} from "./scorecard-fact.ts";
import { type JudgedInput, judgeTiles } from "./scorecard-tiles.ts";
import { bucket } from "./scorecard-week.ts";

/** A pass rate with its Wilson 95% interval; rate, low and high are null when `n` is 0. */
export type Rate = {
  n: number;
  pass: number;
  rate: number | null;
  low: number | null;
  high: number | null;
};

/** The numbers of the `efficiency` dimension; null when no task is finished. */
export type Efficiency = {
  costPerSuccessUsd: number | null;
  turnsPerTask: number | null;
  toolCallsPerTask: number | null;
  medianWallSeconds: number | null;
};

/** The numbers of the `collaboration` dimension (leads and teams). */
export type Collaboration = {
  subtasksPerTask: number | null;
  meanDepth: number | null;
  maxDepth: number | null;
  reworkPerTask: number | null;
  questionsPerTask: number | null;
  approvalsPerTask: number | null;
};

/**
 * A judge-graded dimension over the weekly sample of real tasks: pass rate of
 * the pass and fail verdicts (unknown ones are left out), with its Wilson
 * interval. `calibrated` is false when the judge behind it has no calibration
 * that meets the bar (ADR 0162 §5); the tile is shown flagged, never hidden.
 * `calibratedBy` says whose labels calibrated it, only when `calibrated`.
 */
export type JudgeTile = Rate & {
  rubric: string;
  calibrated: boolean;
  calibratedBy?: CalibrationBasis;
};

/** One bucket of a scorecard: an ISO week (its Monday, `YYYY-MM-DD`, UTC) or `all`. */
export type ScorecardWeek = {
  week: string;
  /** Every scored task created in the bucket, open ones and canceled ones included. */
  tasks: number;
  /** Canceled tasks: shown apart, out of the success rate. */
  canceled: number;
  success?: Rate & { failed: number };
  /**
   * Explicit ratings only. `auto` counts the tasks whose only rating is one read
   * from the human's reaction (ADR 0172); it never enters the rate.
   */
  rating?: Rate & {
    good: number;
    mixed: number;
    bad: number;
    auto: { good: number; mixed: number; bad: number };
  };
  verified?: Rate;
  /** Passes when the task had no timeout, stall or retry; gate denials are only counted. */
  policy?: Rate & {
    denials: number;
    /** Denials over finished tasks; null when none finished. */
    denialsPerTask: number | null;
    timeouts: number;
    stalls: number;
    retries: number;
  };
  efficiency?: Efficiency;
  collaboration?: Collaboration;
  /** One tile per judge dimension of the profile, by dimension name; present when the sample is read. */
  judged?: Record<string, JudgeTile>;
};

/** A git commit that touched the target's folder. */
export type VersionMarker = { sha: string; date: string; subject: string };

export type Scorecard = {
  /** An agent id, or `team:<id>`. */
  target: string;
  /** The eval profile that chose the dimensions. */
  profile: string;
  /** The scorecard dimensions of the profile, in its order. */
  dimensions: string[];
  /** The whole range, as the week `all`. */
  total: ScorecardWeek;
  /** Oldest first. */
  weeks: ScorecardWeek[];
  versions: VersionMarker[];
};

export type ScorecardsView = {
  since: string | null;
  bucket: "week";
  scorecards: Scorecard[];
  /** Profile files that did not load, as the agent-config loader reports them. */
  errors: { file: string; field: string | null; problem: string }[];
};

/** `team:<id>` is a team's trees; anything else is an agent id. */
export function scopeOf(target: string): ScorecardScope {
  return namesTeam(target)
    ? { kind: "team", id: target.slice(TEAM_PREFIX.length) }
    : { kind: "agent", id: target };
}

/**
 * The scorecard of `target` from its facts: one bucket per UTC week of task
 * creation, oldest first, and the whole range as `all`. With `judged`, each
 * bucket also holds a tile per judge dimension of the profile.
 */
export function buildScorecard(
  target: string,
  profile: Profile,
  facts: ScorecardFact[],
  versions: VersionMarker[] = [],
  judged?: JudgedInput,
): Scorecard {
  const dimensions = profile.scorecard;
  const byWeek = new Map<string, ScorecardFact[]>();
  for (const f of facts) {
    const week = weekOf(f.createdAt);
    byWeek.set(week, [...(byWeek.get(week) ?? []), f]);
  }
  const gradesByWeek = new Map<string, SampledGrade[]>();
  for (const g of judged?.grades ?? []) {
    const week = weekOf(g.taskCreatedAt);
    gradesByWeek.set(week, [...(gradesByWeek.get(week) ?? []), g]);
  }
  const withTiles = (b: ScorecardWeek, grades: SampledGrade[]) => {
    const tiles = judged && judgeTiles(profile, grades, judged);
    return tiles ? { ...b, judged: tiles } : b;
  };
  const weekNames = [
    ...new Set([...byWeek.keys(), ...gradesByWeek.keys()]),
  ].sort();
  const weeks = weekNames.map((w) =>
    withTiles(
      bucket(w, byWeek.get(w) ?? [], dimensions),
      gradesByWeek.get(w) ?? [],
    ),
  );
  return {
    target,
    profile: profile.name,
    dimensions: [...dimensions],
    total: withTiles(bucket("all", facts, dimensions), judged?.grades ?? []),
    weeks,
    versions,
  };
}
