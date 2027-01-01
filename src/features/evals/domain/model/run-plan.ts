// The rules of a suite run before and beside its trials (ADR 0162 §2, §6): what
// a start may ask, which cases a suite takes, the trials of each case and the
// folder whose version the run records.
import type { EvalCase, Suite } from "./case.ts";
import type { EvalResult } from "./eval-result.ts";

/** `regression` and `capability` cases outside held-out folders, or the held-out ones. */
export type RunSuite = Suite | "holdout";

export const DEFAULT_RUN_BUDGET_USD = 5;
/** How long a trial's task may run before the runner cancels it. */
export const DEFAULT_TRIAL_TIMEOUT_MS = 30 * 60 * 1000;

const SUITES: readonly string[] = ["regression", "capability", "holdout"];
/** More trials than this per case is a mistake, not a measurement. */
export const MAX_TRIALS = 50;

/** Held-out cases live outside every checkout, so no ref holds them (ADR 0167). */
export const HELD_OUT_FROM_REF = "held-out cases are never read from a ref";

export const CANCELED_REASON = "run canceled";

/** The grader of a trial's roll-up row when the trial counts in no rate. */
export const SKIPPED_GRADER = "runner:skipped";

/** Why a start cannot be asked as it is; null when it can. */
export function startRefusal(asked: {
  suite?: string | undefined;
  trials?: number | undefined;
  budgetUsd?: number | undefined;
}): string | null {
  const { suite, trials, budgetUsd } = asked;
  if (suite !== undefined && !SUITES.includes(suite)) {
    return `suite must be one of ${SUITES.join(", ")}, got '${suite}'`;
  }
  if (
    trials !== undefined &&
    (!Number.isInteger(trials) || trials < 1 || trials > MAX_TRIALS)
  ) {
    return `trials must be a whole number from 1 to ${MAX_TRIALS}`;
  }
  if (
    budgetUsd !== undefined &&
    !(Number.isFinite(budgetUsd) && budgetUsd > 0)
  ) {
    return "budget must be a number of USD above 0";
  }
  return null;
}

const selects = (c: EvalCase, suite: RunSuite) =>
  suite === "holdout" ? c.heldout : !c.heldout && c.suite === suite;

/** The cases of `target` that the suite takes, in the order they run. */
export const casesOfRun = (
  all: readonly EvalCase[],
  target: string,
  suite: RunSuite,
): EvalCase[] =>
  all
    .filter((c) => c.target === target && selects(c, suite))
    .sort((a, b) => a.id.localeCompare(b.id));

export const noCasesReason = (
  target: string,
  suite: RunSuite,
  ref: string | undefined,
): string =>
  `no ${suite} cases for ${target}${ref === undefined ? "" : ` at ${ref}`}`;

/** The folder of the agent or team that owns a case file: `<owner>/<id>/evals/<suite>/<case>.md`. */
const ownerDir = (file: string) => file.split("/").slice(0, -3).join("/");

/** The plan of a run over `cases`, which must hold at least one. */
export function planRun(cases: readonly EvalCase[], trials?: number) {
  const first = cases[0] as EvalCase;
  return {
    /** Trials by case id. */
    planned: Object.fromEntries(
      cases.map((c) => [c.id, trials ?? c.trials]),
    ) as Record<string, number>,
    kind: first.suite,
    trials: trials ?? Math.max(...cases.map((c) => c.trials)),
    ownerDir: ownerDir(first.file),
  };
}

/** A result row as a trial writes it; the judge keys are set only by judge grades. */
export type TrialResultInput = Omit<
  EvalResult,
  "id" | "runId" | "createdAt" | "judgeModel" | "resultHash"
> &
  Partial<Pick<EvalResult, "judgeModel" | "resultHash">>;

export const trialResult = (
  input: TrialResultInput,
  row: { id: string; runId: string; createdAt: string },
): EvalResult => ({
  judgeModel: null,
  resultHash: null,
  ...input,
  ...row,
});

/** The row of a trial the run did not start: canceled, or its budget spent. */
export const skippedTrial = (
  caseId: string,
  trial: number,
  canceled: boolean,
  budgetUsd: number,
): TrialResultInput => ({
  caseId,
  trial,
  taskId: "",
  dimension: "trial",
  verdict: "unknown",
  value: 0,
  grader: SKIPPED_GRADER,
  reason: canceled ? CANCELED_REASON : `run budget of $${budgetUsd} spent`,
});

/** How a run that did not end with an error ended. */
export const runStatus = (canceled: boolean, skipped: number) =>
  canceled ? "canceled" : skipped > 0 ? "stopped" : "completed";
