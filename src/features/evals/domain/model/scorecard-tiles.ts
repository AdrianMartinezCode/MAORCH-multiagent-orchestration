// The judge tiles of a scorecard's bucket (ADR 0162 §5).
import { judgeGraderParts } from "./judge.ts";
import type { Profile } from "./profile.ts";
import type { CalibrationBasisOf, IsCalibrated } from "./run-view.ts";
import type { JudgeTile } from "./scorecard.ts";
import type { SampledGrade } from "./scorecard-fact.ts";
import { rateOf } from "./scorecard-week.ts";

/** The weekly sample's judge rows of a target, and which judges are calibrated. */
export type JudgedInput = Calibrations & { grades: SampledGrade[] };

/** Which judges are calibrated, and on whose labels. */
export type Calibrations = {
  calibrated: IsCalibrated;
  basisOf?: CalibrationBasisOf;
};

/** One tile per judge dimension of the profile over `grades` (the bucket's own). */
export function judgeTiles(
  profile: Profile,
  grades: SampledGrade[],
  { calibrated, basisOf }: Calibrations,
): Record<string, JudgeTile> | undefined {
  const dims = profile.dimensions.filter((d) => d.grader === "judge");
  if (dims.length === 0) return undefined;
  const tiles: Record<string, JudgeTile> = {};
  for (const d of dims) {
    const known = grades.filter(
      (g) => g.dimension === d.name && g.verdict !== "unknown",
    );
    // Every judge behind the tile must be calibrated, and some judge must be behind it.
    const all =
      known.length > 0 &&
      known.every((g) => {
        const parts = judgeGraderParts(g.grader);
        return (
          parts !== null && calibrated(parts.rubric, parts.sha, g.judgeModel)
        );
      });
    // Judges calibrated on different labels make a mixed tile.
    const bases = new Set(
      known.map((g) => {
        const parts = judgeGraderParts(g.grader);
        return parts && basisOf?.(parts.rubric, parts.sha, g.judgeModel);
      }),
    );
    const calibratedBy = bases.size > 1 ? "mixed" : [...bases][0];
    tiles[d.name] = {
      ...rateOf(known.filter((g) => g.verdict === "pass").length, known.length),
      rubric: d.rubric ?? d.name,
      calibrated: all,
      ...(all && calibratedBy && { calibratedBy }),
    };
  }
  return tiles;
}
