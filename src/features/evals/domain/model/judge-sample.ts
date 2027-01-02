// The weekly sample (ADR 0162 §5): which real tasks the judges grade, and under
// which caps. Every rated task is judged, and each target gets up to five unrated
// ones per ISO week, picked by the hash of the task id so the pick is stable.
// Stale pairs (judged, but not at the rubric's version of today) are judged
// again (ADR 0183). A call's judge cost and new judge tasks are capped.
import { isEvalCaller } from "../../../../core/shared/caller.ts";
import { neverJudged } from "./eval-item.ts";
import type { EvalResult, RealJudgeRow } from "./eval-result.ts";
import { weekOf } from "./iso-week.ts";
import {
  JUDGE_BUDGET_USD,
  type JudgeGrade,
  judgeGraderParts,
  resultHash,
} from "./judge.ts";
import type { SampleCandidate } from "./judged-item.ts";
import type { Profile } from "./profile.ts";

/** Unrated tasks judged per target and ISO week. */
export const PER_TARGET = 5;
/** What one sampling call may spend on judges, in total. */
export const SAMPLE_CAP_USD = 5;
/**
 * How many judge tasks one sampling call may make, unless it says otherwise. A
 * judge on a subscription costs $0, so the dollar cap alone never stops it.
 */
export const SAMPLE_MAX_ITEMS = 40;
/** The requester judge tasks of the sampler carry. */
export const SAMPLE_REQUESTER = "evals:judge";

/** Judge tasks at once when no server says; the default of `serve --parallel`. */
const DEFAULT_JUDGE_PARALLEL = 4;

/** The judge tasks to run at once: the server's limit when it is a whole number from 1 up (ADR 0168 §7). */
export const judgeParallel = (server: number | undefined): number =>
  server !== undefined && Number.isInteger(server) && server >= 1
    ? server
    : DEFAULT_JUDGE_PARALLEL;

const DAY_MS = 86_400_000;
/** Sums of cents drift in floating point; the cap is met within this. */
const CAP_EPSILON = 1e-9;

export type SampleTask = {
  id: string;
  agent: string;
  team?: string | null;
  createdAt: string;
  /** The task has feedback. */
  rated: boolean;
  /** The `rubrics:` of the agent's eval profile. */
  profileRubrics: string[];
  requestedBy?: string;
  /** The task's agent labels judged items, so it is never judged. */
  labeller?: boolean;
};

/** No sample judges the tasks of the judge, of a labeller or of an eval run. */
function judgeable(
  t: Pick<SampleTask, "agent" | "requestedBy" | "labeller">,
): boolean {
  return (
    !neverJudged(t.agent, t.labeller ?? false) &&
    !isEvalCaller(t.requestedBy ?? "")
  );
}

/**
 * The task and rubric pairs to judge. Rated tasks all, unrated ones up to
 * `perTarget` per target and week. `until` leaves out the tasks created at or
 * after it.
 */
export function pickSample(
  tasks: SampleTask[],
  opts: { since: string; until?: string; perTarget?: number },
): { taskId: string; rubric: string }[] {
  const perTarget = opts.perTarget ?? PER_TARGET;
  const eligible = tasks.filter(
    (t) =>
      t.createdAt >= opts.since &&
      (opts.until === undefined || t.createdAt < opts.until) &&
      judgeable(t),
  );
  const picked = eligible.filter((t) => t.rated);
  const buckets = new Map<string, SampleTask[]>();
  for (const t of eligible.filter((t) => !t.rated)) {
    const key = `${t.agent}\0${weekOf(t.createdAt)}`;
    buckets.set(key, [...(buckets.get(key) ?? []), t]);
  }
  for (const bucket of buckets.values()) {
    picked.push(
      ...[...bucket]
        .sort((a, b) => resultHash(a.id).localeCompare(resultHash(b.id)))
        .slice(0, perTarget),
    );
  }
  return picked
    .sort(
      (a, b) =>
        a.createdAt.localeCompare(b.createdAt) || (a.id < b.id ? -1 : 1),
    )
    .flatMap((t) =>
      t.profileRubrics.map((rubric) => ({ taskId: t.id, rubric })),
    );
}

/** Where the sample of a period starts: what was asked, else a week ago. */
export const sampleSince = (since: string | undefined, now: number): string =>
  since ?? new Date(now - 7 * DAY_MS).toISOString();

/** One task to judge by one rubric, written under one dimension. */
export type ItemPick = { task: SampleCandidate; rubric: string; dim: string };

/**
 * The pairs `pickSample` takes from the candidates created since `since`.
 * `profiles` holds the eval profile of each agent that has one, `labellers` the
 * agents that label judged items. With `until`, only those created before it.
 */
export function periodPicks(
  candidates: readonly SampleCandidate[],
  since: string,
  profiles: ReadonlyMap<string, Profile>,
  labellers: ReadonlySet<string>,
  until?: string,
): ItemPick[] {
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const picks = pickSample(
    candidates.map((c) => ({
      id: c.id,
      agent: c.agent,
      team: c.team,
      createdAt: c.createdAt,
      rated: c.rated,
      requestedBy: c.requestedBy,
      profileRubrics: profiles.get(c.agent)?.rubrics ?? [],
      labeller: labellers.has(c.agent),
    })),
    { since, ...(until !== undefined && { until }) },
  );
  return picks.flatMap(({ taskId, rubric }) => {
    const task = byId.get(taskId);
    if (!task) return [];
    // The profile dimension that names the rubric, else the rubric's own name.
    const dim =
      profiles.get(task.agent)?.dimensions.find((d) => d.rubric === rubric)
        ?.name ?? rubric;
    return [{ task, rubric, dim }];
  });
}

/** A task a sample may judge again, with the rows of one rubric it was judged by. */
export type JudgedPair = {
  task: SampleCandidate;
  rubric: string;
  /** Oldest first. */
  rows: RealJudgeRow[];
};

/**
 * The pairs judged before of the tasks a sample may judge, in the order of the
 * tasks. The rubric is the stored grader's; `rows` come oldest first.
 */
export function judgedPairs(
  rows: readonly RealJudgeRow[],
  tasks: readonly SampleCandidate[],
  labellers: ReadonlySet<string>,
): JudgedPair[] {
  // Per task, then per rubric.
  const judged = new Map<string, Map<string, RealJudgeRow[]>>();
  for (const row of rows) {
    const parts = judgeGraderParts(row.grader);
    if (!parts) continue;
    const pairs = judged.get(row.taskId) ?? new Map<string, RealJudgeRow[]>();
    const of = pairs.get(parts.rubric) ?? [];
    judged.set(row.taskId, pairs.set(parts.rubric, [...of, row]));
  }
  return tasks
    .filter((t) => judgeable({ ...t, labeller: labellers.has(t.agent) }))
    .flatMap((task) =>
      [...(judged.get(task.id) ?? [])].map(([rubric, of]) => ({
        task,
        rubric,
        rows: of,
      })),
    );
}

/**
 * The pairs whose newest verdict at the rubric's current version is missing or
 * `unknown` (ADR 0183). The dimension is the one of the pair's newest row.
 * `shas` holds the current version of each rubric that has a file.
 */
export function stalePicks(
  pairs: readonly JudgedPair[],
  shas: ReadonlyMap<string, string>,
): ItemPick[] {
  return pairs.flatMap(({ task, rubric, rows }) => {
    const sha = shas.get(rubric);
    if (sha === undefined) return [];
    const atCurrent = rows
      .filter((r) => judgeGraderParts(r.grader)?.sha === sha)
      .at(-1);
    if (atCurrent && atCurrent.verdict !== "unknown") return [];
    const { dimension } = rows.at(-1) as RealJudgeRow;
    return [{ task, rubric, dim: dimension }];
  });
}

/** The period's picks, then the stale pairs it does not hold already. */
export function mergePicks(
  period: readonly ItemPick[],
  stale: readonly ItemPick[],
): ItemPick[] {
  const key = (p: ItemPick) => `${p.task.id}\0${p.rubric}`;
  const picked = new Set(period.map(key));
  return [...period, ...stale.filter((p) => !picked.has(key(p)))];
}

export type SampleReport = {
  /** Items graded, cached ones included. */
  judged: number;
  cached: number;
  /** Items whose verdict is unknown (they are retried by the next sample). */
  unknown: number;
  costUsd: number;
  /** The cap was reached before every picked item was judged. */
  capped: boolean;
  /** New judge tasks made. */
  created: number;
  /** The item limit stopped the call with picks left. */
  limited: boolean;
};

/** The report of a call that has judged nothing yet. */
export const EMPTY_SAMPLE: Readonly<SampleReport> = {
  judged: 0,
  cached: 0,
  unknown: 0,
  costUsd: 0,
  capped: false,
  created: 0,
  limited: false,
};

// Each judge in flight may still spend its whole budget, so that much counts as
// spent until it answers.
const reserved = (report: SampleReport, inflight: number): number =>
  report.costUsd + inflight * JUDGE_BUDGET_USD;

/**
 * The cap that forbids a new judge task now, or null: `capped` when the judges
 * have spent the cap, `limited` when `maxItems` judge tasks were made, both
 * counting the `inflight` ones still running.
 */
export function capReached(
  report: SampleReport,
  inflight: number,
  maxItems: number,
): "capped" | "limited" | null {
  if (reserved(report, inflight) >= SAMPLE_CAP_USD - CAP_EPSILON) {
    return "capped";
  }
  // A running item may yet turn out to need no task (cached, refused).
  return report.created + inflight >= maxItems ? "limited" : null;
}

/** What a starting judge task may spend; `inflight` counts it too. */
export const leftForJudge = (report: SampleReport, inflight: number): number =>
  SAMPLE_CAP_USD - reserved(report, inflight) + JUDGE_BUDGET_USD;

/** The row of no run that a grade of a real task is stored as. */
export const realRow = (
  g: JudgeGrade,
  taskId: string,
  id: string,
  createdAt: string,
): EvalResult => ({
  id,
  runId: null,
  caseId: "real",
  trial: 0,
  taskId,
  dimension: g.dim,
  verdict: g.verdict,
  value: g.value ?? null,
  grader: g.grader,
  reason: g.reason,
  createdAt,
  judgeModel: g.judgeModel,
  resultHash: g.resultHash,
});

/** The report with one more grade counted. */
export const withGrade = (
  report: SampleReport,
  g: JudgeGrade,
): SampleReport => ({
  ...report,
  judged: report.judged + 1,
  costUsd: report.costUsd + g.costUsd,
  cached: report.cached + (g.cached ? 1 : 0),
  created: report.created + (g.created ? 1 : 0),
  unknown: report.unknown + (g.verdict === "unknown" ? 1 : 0),
});
