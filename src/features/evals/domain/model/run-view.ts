// A suite run as the grid a person reads (ADR 0162 §2): cases by trials with
// each verdict, its reasons and task, pass@1, pass^k and the policy rate with
// the gate denials per task. Pure: built from the run row and its result rows.
import type { CalibrationBasis } from "./calibration.ts";
import type { EvalRun } from "./eval-run.ts";
import { judgeGraderParts } from "./judge.ts";
import { SKIPPED_GRADER } from "./run-plan.ts";
import { summarizeRun, type TrialRow } from "./run-summary.ts";
import { type Interval, type Verdict, wilson } from "./stats.ts";

/** One grader's verdict on one dimension of a trial. */
export type GradeView = {
  dim: string;
  verdict: Verdict;
  value: number | null;
  grader: string;
  reason: string | null;
  /**
   * Only on a judge grade (`judge:<rubric>@<sha>`): whether that rubric version
   * and judge model agree with the human labels enough to trust (ADR 0162 §5).
   * False is a flag to show, never a reason to hide the grade.
   */
  calibrated?: boolean;
  /** Whose labels calibrated it; only when `calibrated`. */
  calibratedBy?: CalibrationBasis;
};

/** Whether a judge (rubric, rubric version, judge model) is calibrated. */
export type IsCalibrated = (
  rubric: string,
  sha: string,
  judgeModel: string,
) => boolean;

/** Whose labels calibrated a judge; undefined when it is not calibrated. */
export type CalibrationBasisOf = (
  rubric: string,
  sha: string,
  judgeModel: string,
) => CalibrationBasis | undefined;

export type TrialView = {
  trial: number;
  /** All graders as one; `unknown` for a skipped trial. */
  verdict: Verdict;
  /** The run's budget was spent before this trial. */
  skipped: boolean;
  /** "" when no task was made (a skipped trial, or a workspace or task that failed). */
  taskId: string;
  costUsd: number;
  /** Gate denials in the trial's task, from its policy grade; null when it was not graded. */
  denials: number | null;
  /** The graders that did not pass, with why. A runner error or skip is one entry on `trial`. */
  reasons: GradeView[];
  /** Every grader, in the order they ran. */
  grades: GradeView[];
};

export type CaseView = {
  caseId: string;
  planned: number;
  /** Trials that ran, and those that passed every grader. */
  n: number;
  c: number;
  skipped: number;
  passAt1: number | null;
  passHatK: number | null;
  trials: TrialView[];
};

export type PolicyView = {
  /** Trials with a policy verdict, and those that passed it. */
  n: number;
  pass: number;
  rate: number | null;
  interval: Interval | null;
  /** Denials do not fail the policy dimension; they are shown beside the rate. */
  totalDenials: number;
  denialsPerTask: number | null;
  denials: { caseId: string; trial: number; taskId: string; denials: number }[];
};

export type RunView = {
  run: EvalRun;
  passAt1: number | null;
  passHatK: number | null;
  skipped: number;
  costUsd: number;
  policy: PolicyView;
  cases: CaseView[];
};

/** A held-out run as an agent may read it: the run row and totals, no case, grade, reason or task id. */
export type HoldoutRunView = Pick<
  RunView,
  "run" | "passAt1" | "passHatK" | "skipped" | "costUsd"
> & { policyRate: number | null; heldOut: true };

/**
 * The held-out cases are not read by the agents that write cases (ADR 0167), and
 * a case id, a reason or a trial task would show them: so only totals pass.
 */
export function holdoutTotals(view: RunView): HoldoutRunView {
  return {
    run: view.run,
    passAt1: view.passAt1,
    passHatK: view.passHatK,
    skipped: view.skipped,
    costUsd: view.costUsd,
    policyRate: view.policy.rate,
    heldOut: true,
  };
}

type Result = {
  caseId: string;
  trial: number;
  taskId: string;
  dimension: string;
  verdict: Verdict;
  value: number | null;
  grader: string;
  reason: string | null;
  judgeModel?: string | null;
};

/** The calibration fields of a judge's grade; none for any other grader. */
function calibrationFields(
  r: Result,
  isCalibrated?: IsCalibrated,
  basisOf?: CalibrationBasisOf,
): Pick<GradeView, "calibrated" | "calibratedBy"> {
  const judge = judgeGraderParts(r.grader);
  if (!judge) return {};
  const of = [judge.rubric, judge.sha, r.judgeModel ?? ""] as const;
  const calibrated = isCalibrated?.(...of) ?? false;
  const calibratedBy = calibrated ? basisOf?.(...of) : undefined;
  return { calibrated, ...(calibratedBy && { calibratedBy }) };
}

const grade = (
  r: Result,
  isCalibrated?: IsCalibrated,
  basisOf?: CalibrationBasisOf,
): GradeView => ({
  dim: r.dimension,
  verdict: r.verdict,
  value: r.value,
  grader: r.grader,
  reason: r.reason,
  ...calibrationFields(r, isCalibrated, basisOf),
});

/**
 * `results` come ordered by case, trial and the order they were written.
 * `isCalibrated` says which judges are calibrated; none are when it is absent.
 * `basisOf` says on whose labels.
 */
export function runView(
  run: EvalRun,
  results: Result[],
  isCalibrated?: IsCalibrated,
  basisOf?: CalibrationBasisOf,
): RunView {
  const byTrial = new Map<string, Result[]>();
  for (const r of results) {
    const key = `${r.caseId}\u0000${r.trial}`;
    byTrial.set(key, [...(byTrial.get(key) ?? []), r]);
  }
  const cases = new Map<string, TrialView[]>();
  const rows: TrialRow[] = [];
  const policyRows: PolicyView["denials"] = [];
  let policyPass = 0;
  let policyN = 0;
  for (const mine of byTrial.values()) {
    const first = mine[0] as Result;
    const roll = mine.find((r) => r.dimension === "trial");
    // A trial still running has graders only after it ends; one without a roll-up is not shown yet.
    if (!roll) continue;
    const skipped = roll.grader === SKIPPED_GRADER;
    const grades = mine
      .filter((r) => r.dimension !== "trial")
      .map((r) => grade(r, isCalibrated, basisOf));
    const policy = mine.find((r) => r.dimension === "policy");
    const view: TrialView = {
      trial: first.trial,
      verdict: roll.verdict,
      skipped,
      taskId: roll.taskId,
      costUsd: skipped ? 0 : (roll.value ?? 0),
      denials: policy?.value ?? null,
      reasons: [
        ...grades.filter((g) => g.verdict !== "pass"),
        ...(roll.grader.startsWith("runner:") ? [grade(roll)] : []),
      ],
      grades,
    };
    cases.set(first.caseId, [...(cases.get(first.caseId) ?? []), view]);
    rows.push({
      caseId: first.caseId,
      trial: first.trial,
      verdict: roll.verdict,
      skipped,
      costUsd: view.costUsd,
    });
    if (policy && policy.verdict !== "unknown") {
      policyN++;
      if (policy.verdict === "pass") policyPass++;
      policyRows.push({
        caseId: first.caseId,
        trial: first.trial,
        taskId: roll.taskId,
        denials: policy.value ?? 0,
      });
    }
  }
  // A run that did not reach its end has not shown all the trials it planned.
  const unfinished = run.status === "running" || run.status === "interrupted";
  const planned = unfinished
    ? Object.fromEntries([...cases.keys()].map((id) => [id, run.trials]))
    : {};
  const summary = summarizeRun(rows, planned);
  const totalDenials = policyRows.reduce((s, d) => s + d.denials, 0);
  return {
    run,
    passAt1: summary.passAt1,
    passHatK: summary.passHatK,
    skipped: summary.skipped,
    costUsd: summary.costUsd,
    policy: {
      n: policyN,
      pass: policyPass,
      rate: policyN === 0 ? null : policyPass / policyN,
      interval: wilson(policyPass, policyN),
      totalDenials,
      denialsPerTask: policyN === 0 ? null : totalDenials / policyN,
      denials: policyRows,
    },
    cases: summary.cases.map((c) => ({
      ...c,
      trials: (cases.get(c.caseId) ?? []).sort((a, b) => a.trial - b.trial),
    })),
  };
}
