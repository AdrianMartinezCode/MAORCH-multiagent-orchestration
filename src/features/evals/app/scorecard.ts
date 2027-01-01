// The scorecard read model (ADR 0162 §2) over the evals store. The arithmetic is
// in domain/model/scorecard.ts; the facts come from the store and the profile
// says which dimensions are shown.

import type { Profile } from "../domain/model/profile.ts";
import {
  buildScorecard,
  type Scorecard,
  scopeOf,
  type VersionMarker,
} from "../domain/model/scorecard.ts";
import type {
  Calibrations,
  JudgedInput,
} from "../domain/model/scorecard-tiles.ts";
import type { EvalsStore } from "../ports/store.ts";
import {
  calibrationBasisLookup,
  calibrationLookup,
  calibrationRows,
} from "./labels.ts";

export { weekOf } from "../domain/model/iso-week.ts";
export { buildScorecard, scopeOf } from "../domain/model/scorecard.ts";
export type {
  Calibrations,
  JudgedInput,
} from "../domain/model/scorecard-tiles.ts";

/** What `scorecardFor` reads: the facts, and for the judge tiles the sample and the calibration. */
export type ScorecardReads = Pick<EvalsStore, "scorecardFacts"> &
  Partial<
    Pick<EvalsStore, "evalTaskIds" | "sampledGrades" | "labels" | "judgedItems">
  >;

/**
 * Whether a judge is calibrated, from the store's labels and judged items. It
 * does not depend on the target, so a view reads it once for all of them.
 * Undefined when the store keeps no labels or judged items.
 */
export function calibrationOf(store: ScorecardReads): Calibrations | undefined {
  const { labels, judgedItems } = store;
  if (!labels || !judgedItems) return undefined;
  const rows = calibrationRows({
    store: {
      labels: labels.bind(store),
      judgedItems: judgedItems.bind(store),
    },
  });
  return {
    calibrated: calibrationLookup(rows),
    basisOf: calibrationBasisLookup(rows),
  };
}

/** The scorecard of one agent or `team:<id>`, read from the store; `calibrated` and `basisOf` are `calibrationOf(store)` when the caller has it already. */
export function scorecardFor(
  store: ScorecardReads,
  target: string,
  profile: Profile,
  opts: {
    since?: string;
    versions?: VersionMarker[];
    /** `store.evalTaskIds()` when the caller has it already. */
    evalTasks?: readonly string[];
  } & Partial<Calibrations> = {},
): Scorecard {
  const scope = scopeOf(target);
  const facts = store.scorecardFacts(scope, opts.since, opts.evalTasks);
  const { sampledGrades } = store;
  const { calibrated, basisOf } = opts;
  const calibration = calibrated
    ? { calibrated, ...(basisOf && { basisOf }) }
    : sampledGrades
      ? calibrationOf(store)
      : undefined;
  const judged: JudgedInput | undefined =
    sampledGrades && calibration
      ? {
          grades: sampledGrades.call(store, scope, opts.since),
          ...calibration,
        }
      : undefined;
  return buildScorecard(target, profile, facts, opts.versions ?? [], judged);
}
