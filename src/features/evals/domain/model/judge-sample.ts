// The weekly sample (ADR 0162 §5): which real tasks the judges grade, and under
// which caps. Every rated task is judged, and each target gets up to five unrated
// ones per ISO week, picked by the hash of the task id so the pick is stable.
// Stale pairs (judged, but not at the rubric's version of today) are judged
// again (ADR 0183). A call's judge cost and new judge tasks are capped.
import { isEvalCaller } from "./eval-caller.ts";
import { JUDGE_AGENT } from "./eval-item.ts";
import type { RealJudgeRow } from "./eval-result.ts";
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
    t.agent !== JUDGE_AGENT &&
    !t.labeller &&
    !isEvalCaller(t.requestedBy ?? "")
  );
}

/** The task and rubric pairs to judge. Rated tasks all, unrated ones up to `perTarget` per target and week. */
export function pickSample(
  tasks: SampleTask[],
  opts: { since: string; perTarget?: number },
): { taskId: string; rubric: string }[] {
  const perTarget = opts.perTarget ?? PER_TARGET;
  const eligible = tasks.filter(
    (t) => t.createdAt >= opts.since && judgeable(t),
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

/** The pairs `pickSample` takes from the candidates created since `since`. */
export function periodPicks(
  candidates: readonly SampleCandidate[],
  since: string,
  profile: (agent: string) => Profile | null,
  labeller: (agent: string) => boolean,
): ItemPick[] {
  const profiles = new Map<string, Profile | null>();
  const profileOf = (agent: string) => {
    if (!profiles.has(agent)) profiles.set(agent, profile(agent));
    return profiles.get(agent) ?? null;
  };
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const picks = pickSample(
    candidates.map((c) => ({
      id: c.id,
      agent: c.agent,
      team: c.team,
      createdAt: c.createdAt,
      rated: c.rated,
      requestedBy: c.requestedBy,
      profileRubrics: profileOf(c.agent)?.rubrics ?? [],
      labeller: labeller(c.agent),
    })),
    { since },
  );
  return picks.flatMap(({ taskId, rubric }) => {
    const task = byId.get(taskId);
    if (!task) return [];
    // The profile dimension that names the rubric, else the rubric's own name.
    const dim =
      profileOf(task.agent)?.dimensions.find((d) => d.rubric === rubric)
        ?.name ?? rubric;
    return [{ task, rubric, dim }];
  });
}

/**
 * The pairs judged before whose newest verdict at the rubric's current version
 * is missing or `unknown` (ADR 0183). The rubric is the stored grader's, the
 * dimension the one of the pair's newest row. `rows` come oldest first.
 */
export function stalePicks(
  rows: readonly RealJudgeRow[],
  tasks: () => readonly SampleCandidate[],
  labeller: (agent: string) => boolean,
  currentSha: (rubric: string) => string | null,
): ItemPick[] {
  // Per task, then per rubric.
  const judged = new Map<string, Map<string, RealJudgeRow[]>>();
  for (const row of rows) {
    const parts = judgeGraderParts(row.grader);
    if (!parts) continue;
    const pairs = judged.get(row.taskId) ?? new Map<string, RealJudgeRow[]>();
    const of = pairs.get(parts.rubric) ?? [];
    judged.set(row.taskId, pairs.set(parts.rubric, [...of, row]));
  }
  return tasks()
    .filter((t) => judgeable({ ...t, labeller: labeller(t.agent) }))
    .flatMap((task) =>
      [...(judged.get(task.id) ?? [])].flatMap(([rubric, of]) => {
        const sha = currentSha(rubric);
        if (sha === null) return [];
        const atCurrent = of
          .filter((r) => judgeGraderParts(r.grader)?.sha === sha)
          .at(-1);
        if (atCurrent && atCurrent.verdict !== "unknown") return [];
        const { dimension } = of.at(-1) as RealJudgeRow;
        return [{ task, rubric, dim: dimension }];
      }),
    );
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

/**
 * Judges the picks, up to `parallel` at a time. Stops when the judges have spent
 * the cap, counting what the ones still running may spend, or when `maxItems`
 * judge tasks were made, counting the running ones as made. `judge` grades one
 * pick and writes the grade; `leftUsd` is what its judge task may spend.
 */
export async function judgeUnderCaps(
  picks: readonly ItemPick[],
  limits: { parallel?: number; maxItems: number },
  judge: (pick: ItemPick, leftUsd: number) => Promise<JudgeGrade>,
): Promise<SampleReport> {
  const report: SampleReport = {
    judged: 0,
    cached: 0,
    unknown: 0,
    costUsd: 0,
    capped: false,
    created: 0,
    limited: false,
  };
  // Each judge in flight may still spend its whole budget, so a new one starts
  // only while what is spent plus what the running ones may spend is under the cap.
  const parallel = Math.max(1, Math.floor(limits.parallel ?? 1));
  let inflight = 0;
  let next = 0;
  let stopped = false;
  const waiting: (() => void)[] = [];
  const wake = () => {
    for (const w of waiting.splice(0)) w();
  };
  const reserved = () => report.costUsd + inflight * JUDGE_BUDGET_USD;
  const spentOut = () => reserved() >= SAMPLE_CAP_USD - CAP_EPSILON;
  // A running item may yet turn out to need no task (cached, refused).
  const full = () => report.created + inflight >= limits.maxItems;

  const judgeOne = async (pick: ItemPick) => {
    const g = await judge(pick, SAMPLE_CAP_USD - reserved() + JUDGE_BUDGET_USD);
    report.judged++;
    report.costUsd += g.costUsd;
    if (g.cached) report.cached++;
    if (g.created) report.created++;
    if (g.verdict === "unknown") report.unknown++;
  };

  const worker = async () => {
    while (!stopped && next < picks.length) {
      if (spentOut() || full()) {
        if (inflight === 0) {
          if (spentOut()) report.capped = true;
          else report.limited = true;
          stopped = true;
          wake();
          return;
        }
        await new Promise<void>((resolve) => waiting.push(resolve));
        continue;
      }
      const pick = picks[next++] as ItemPick;
      inflight++;
      try {
        await judgeOne(pick);
      } finally {
        inflight--;
        wake();
      }
    }
  };
  await Promise.all(Array.from({ length: parallel }, worker));
  return report;
}
