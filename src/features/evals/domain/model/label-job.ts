import type { Label, LabelEvidence } from "./label.ts";

/**
 * Whether a job's answer was made at an older rubric version than a label the
 * task already has at the current one. Such an answer never replaces that label.
 */
export function isOutdatedAnswer(
  job: { readonly taskId: string; readonly rubricSha: string },
  currentSha: string,
  labels: readonly Pick<Label, "taskId" | "rubricSha">[],
): boolean {
  return (
    job.rubricSha !== currentSha &&
    labels.some((l) => l.taskId === job.taskId && l.rubricSha === currentSha)
  );
}

export type LabelJobState =
  | "working"
  | "labelled"
  | "unsure"
  | "failed"
  | "retried";

/**
 * One labelling attempt (`eval_label_jobs`): the item (task, rubric at one
 * version), the task that labels it and, once it ends, what it answered. An
 * `unsure` answer lives here and writes no label.
 */
export type LabelJob = {
  readonly id: string;
  readonly taskId: string;
  readonly rubric: string;
  readonly rubricSha: string;
  readonly attempt: number;
  readonly labelTaskId: string;
  readonly state: LabelJobState;
  readonly verdict: "pass" | "fail" | "unsure" | null;
  readonly rationale: string | null;
  readonly evidence: LabelEvidence[];
  readonly error: string | null;
  readonly model: string | null;
  readonly createdAt: string;
  readonly endedAt: string | null;
};

/** The single settings row of the labelling dispatcher (`eval_labelling`); it starts off. */
export type LabellingSettings = {
  readonly enabled: boolean;
  readonly maxRunning: number;
  readonly dailyUsd: number;
  readonly taskUsd: number;
};

/** Who requests the labelling tasks; a trial's are not part of the daily cap. */
export const LABEL_CALLER = "evals:label";
export const LABEL_TRIAL_CALLER = "evals:label-trial";

/**
 * The workspace of an item whose task had no repo. No folder can exist there, so
 * the runner gives the labeller an empty repo. With none named, the labeller
 * would run in its own default, the server's repo.
 */
export const NO_WORKSPACE = "/dev/null/no-repo";

/** The line of a labelling task's input that names its item. */
const ITEM_LINE = /^Label item (\S+)\.(?=\s|$)/m;

export const labellingInput = (taskId: string, rubric: string): string =>
  `Label item ${taskId}:${rubric}.`;

/** The item a labelling task's input names, or null. */
export const itemRefOf = (input: string | undefined): string | null =>
  input?.match(ITEM_LINE)?.[1] ?? null;

/** What one labelling task may cost: the setting, within its agent's own limit. */
export const labelBudget = (
  maxBudgetUsd: number | undefined,
  taskUsd: number,
): number => Math.min(taskUsd, maxBudgetUsd ?? taskUsd);

/** Midnight UTC of the day of `now`, where the daily cap starts. */
export const startOfDay = (now: number): string =>
  `${new Date(now).toISOString().slice(0, 10)}T00:00:00.000Z`;

/** What the dispatcher reads of a labelling task. */
export type LabelTask = {
  /** Whether the task ended. */
  final: boolean;
  createdAt: string;
  costUsd: number;
  budgetUsd?: number;
  error?: string;
};

/**
 * What today's labelling may still come to: what the tasks that ended cost
 * (`spentUsd`, counted from `since`), and the whole budget of each one still
 * running (never its cost as well). `tasks` are those of the jobs.
 */
export function committedUsd(
  spentUsd: number,
  tasks: readonly Omit<LabelTask, "error">[],
  since: string,
  taskUsd: number,
): number {
  let usd = spentUsd;
  for (const task of tasks) {
    if (task.final) continue;
    if (task.createdAt >= since) usd -= task.costUsd;
    usd += Math.max(task.budgetUsd ?? taskUsd, task.costUsd);
  }
  return usd;
}

/** Whether `cost` more still fits the daily cap. Sums of cents are not exact. */
export const affordable = (
  committed: number,
  cost: number,
  dailyUsd: number,
): boolean => committed + cost <= dailyUsd + 1e-9;

export const workingJobs = (jobs: readonly LabelJob[]): LabelJob[] =>
  jobs.filter((j) => j.state === "working");

/** The attempts at one item, at every rubric version. */
export const jobsOf = (
  jobs: readonly LabelJob[],
  item: Pick<LabelJob, "taskId" | "rubric">,
): LabelJob[] =>
  jobs.filter((j) => j.taskId === item.taskId && j.rubric === item.rubric);

/** The number after the last attempt at this version. */
export const nextAttempt = (
  jobs: readonly LabelJob[],
  rubricSha: string,
): number =>
  Math.max(
    0,
    ...jobs.filter((j) => j.rubricSha === rubricSha).map((j) => j.attempt),
  ) + 1;

/** One retry only: whether `job` is it, as the attempt before it was retried. */
const isRetry = (jobs: readonly LabelJob[], job: LabelJob): boolean =>
  jobsOf(jobs, job).some(
    (j) =>
      j.state === "retried" &&
      j.rubricSha === job.rubricSha &&
      j.attempt === job.attempt - 1,
  );

export type JobStep =
  | { step: "wait" }
  | { step: "retry" }
  | { step: "fail"; error: string };

/**
 * What to do with a working job. It waits while its task runs; once the task
 * ended without an answer it fails (a human's label, one retry only, a changed
 * rubric) or is retried. `task` is null when the task is gone.
 */
export function nextStep(state: {
  jobs: readonly LabelJob[];
  job: LabelJob;
  task: Pick<LabelTask, "final" | "error"> | null;
  /** Who wrote the item's resolved label; null with none. */
  labelledBy: string | null;
  /** The rubric's current version; null with no rubric file. */
  rubricSha: string | null;
}): JobStep {
  const { job, task } = state;
  if (task && !task.final) return { step: "wait" };
  // A retry costs money, and a human's label wins whatever it would say.
  if (state.labelledBy === "human") {
    return { step: "fail", error: "a human labelled the item meanwhile" };
  }
  // A new version of the rubric is a new item's worth of work, not a retry.
  if (isRetry(state.jobs, job) || state.rubricSha !== job.rubricSha) {
    return {
      step: "fail",
      error: task?.error ?? "the labelling task ended without a label",
    };
  }
  return { step: "retry" };
}
