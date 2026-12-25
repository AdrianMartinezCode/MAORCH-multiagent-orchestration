// Weekly judging (ADR 0185): while automatic labelling is on, the last full week
// is judged without anyone asking, one item at a time and at most one start a
// minute. The week's items and how far each is follow from the stored rows and
// judge tasks, so a restart goes on where it was; only a finished week is stored.
import { judgeGraderParts } from "../domain/judge.ts";
import type { EvalsStore, RealJudgeRow } from "../ports/store.ts";
import { JUDGE_TASK_FAILED, judgeItem } from "./judge.ts";
import {
  addRealGrade,
  type ItemPick,
  type PickDeps,
  periodPicks,
  pickKey,
  SAMPLE_CAP_USD,
  type SampleDeps,
  stalePicks,
} from "./sample.ts";
import { weekOf } from "./scorecard.ts";

/** The requester of the weekly judge tasks: their cost is the week's cap. */
export const WEEKLY_REQUESTER = "evals:judge-weekly";
/** The least time between two starts: the judge model's rate limit is low. */
export const WEEKLY_GAP_MS = 60_000;
/** Judge tasks an item gets when they fail, before it stays `unknown`. */
export const WEEKLY_TRIES = 3;

const WEEK_MS = 7 * 86_400_000;
/** Sums of cents drift in floating point. */
const CAP_EPSILON = 1e-9;

export type StatusDeps = PickDeps & {
  store: Pick<EvalsStore, "labellingSettings" | "judgeWeek" | "lastJudgeWeek">;
  clock: SampleDeps["clock"];
};

export type WeeklyDeps = SampleDeps &
  StatusDeps & {
    store: Pick<EvalsStore, "saveJudgeWeek" | "judgeSpend">;
  };

export type JudgingStatus = {
  /** The Monday of the week being or last judged; null before the first one. */
  week: string | null;
  items: number;
  done: number;
  failed: number;
  finished: boolean;
  /** When the next week's judging starts. */
  nextAt: string;
};

/** The last full ISO week at `now`: Monday 00:00 UTC to the next Monday. */
function lastWeek(now: number) {
  const monday = Date.parse(weekOf(new Date(now).toISOString()));
  const at = (ms: number) => new Date(ms).toISOString();
  return {
    week: weekOf(at(monday - WEEK_MS)),
    since: at(monday - WEEK_MS),
    until: at(monday),
    nextAt: at(monday + WEEK_MS),
  };
}

type Item = ItemPick & {
  state: "pending" | "done" | "failed";
  /** Judge tasks that failed on it since the week ended. */
  tries: number;
};

/**
 * The week's sample and then the pairs that were stale when it ended, each with
 * how far it is. A verdict at the rubric's version of today is never asked
 * again; an `unknown` is asked again only when its judge task failed.
 */
function weekItems(from: PickDeps, since: string, until: string): Item[] {
  const deps = readingRubricsOnce(from);
  const period = periodPicks(deps, since, undefined, until);
  const key = (p: ItemPick) => pickKey({ taskId: p.task.id, rubric: p.rubric });
  const picked = new Set(period.map(key));
  const stale = stalePicks(deps, undefined, until).filter(
    (p) => !picked.has(key(p)),
  );
  const rows = currentRows(deps);
  return [...period, ...stale].flatMap((pick): Item[] => {
    if (!deps.judge.rubric(pick.rubric)) return [];
    const all = rows.get(key(pick)) ?? [];
    const later = all.filter((r) => r.createdAt >= until);
    const tries = later.filter((r) =>
      r.reason?.startsWith(JUDGE_TASK_FAILED),
    ).length;
    const answered = all.some(hasVerdict) || later.length > tries;
    const state = answered
      ? "done"
      : tries >= WEEKLY_TRIES
        ? "failed"
        : "pending";
    return [{ ...pick, state, tries }];
  });
}

/** A server's judge reads the rubric files on each call: here once a pass. */
function readingRubricsOnce(deps: PickDeps): PickDeps {
  const seen = new Map<string, ReturnType<PickDeps["judge"]["rubric"]>>();
  const rubric = (name: string) => {
    if (!seen.has(name)) seen.set(name, deps.judge.rubric(name));
    return seen.get(name) ?? null;
  };
  return { ...deps, judge: { rubric } };
}

const hasVerdict = (r: RealJudgeRow) =>
  r.verdict === "pass" || r.verdict === "fail";

/** The judge rows of each pair at its rubric's current version. */
function currentRows(deps: PickDeps): Map<string, RealJudgeRow[]> {
  const byPair = new Map<string, RealJudgeRow[]>();
  for (const row of deps.store.realJudgeRows()) {
    const parts = judgeGraderParts(row.grader);
    if (!parts || deps.judge.rubric(parts.rubric)?.sha !== parts.sha) continue;
    const k = pickKey({ taskId: row.taskId, rubric: parts.rubric });
    const rows = byPair.get(k) ?? [];
    rows.push(row);
    byPair.set(k, rows);
  }
  return byPair;
}

const counts = (items: Item[]) => ({
  items: items.length,
  done: items.filter((i) => i.state === "done").length,
  failed: items.filter((i) => i.state === "failed").length,
});

/** Which week is being or was last judged, and how far it is. */
export function judgingStatus(deps: StatusDeps): JudgingStatus {
  const { week, since, until, nextAt } = lastWeek(deps.clock.now());
  let stored = deps.store.judgeWeek(week);
  if (!stored && deps.store.labellingSettings().enabled) {
    const now = counts(weekItems(deps, since, until));
    return { week, ...now, finished: false, nextAt };
  }
  stored ??= deps.store.lastJudgeWeek();
  if (!stored) {
    return {
      week: null,
      items: 0,
      done: 0,
      failed: 0,
      finished: false,
      nextAt,
    };
  }
  const { finishedAt: _, ...last } = stored;
  return { ...last, finished: true, nextAt };
}

/**
 * The weekly judging of one server. A tick judges at most one item and settles
 * when its row is written; a tick during that returns at once.
 */
export function weeklyJudging(deps: WeeklyDeps): { tick(): Promise<void> } {
  let busy = false;
  let lastStart = Number.NEGATIVE_INFINITY;

  const round = async () => {
    if (!deps.store.labellingSettings().enabled) return;
    const now = deps.clock.now();
    const { week, since, until } = lastWeek(now);
    if (deps.store.judgeWeek(week)) return;
    const spend = deps.store.judgeSpend(WEEKLY_REQUESTER, until);
    // The stored tasks keep the pace across a restart, the memory keeps it
    // when a start made no task.
    const last = Math.max(
      lastStart,
      spend.lastStartAt === null
        ? Number.NEGATIVE_INFINITY
        : Date.parse(spend.lastStartAt),
    );
    if (now - last < WEEKLY_GAP_MS) return;

    const items = weekItems(deps, since, until);
    // The fewest tries first, so a failing item holds no other back.
    const next = items
      .filter((i) => i.state === "pending")
      .sort((a, b) => a.tries - b.tries)[0];
    if (!next || spend.costUsd >= SAMPLE_CAP_USD - CAP_EPSILON) {
      deps.store.saveJudgeWeek({
        week,
        finishedAt: new Date(now).toISOString(),
        ...counts(items),
      });
      return;
    }

    lastStart = now;
    const grade = await judgeItem(deps, {
      taskId: next.task.id,
      result: next.task.result,
      rubric: next.rubric,
      dim: next.dim,
      requestedBy: WEEKLY_REQUESTER,
      leftUsd: SAMPLE_CAP_USD - spend.costUsd,
    });
    // A sample by hand may have written the verdict while this one waited.
    const written = deps.store
      .realJudgeRows()
      .some(
        (r) =>
          r.taskId === next.task.id &&
          r.grader === grade.grader &&
          hasVerdict(r),
      );
    if (!written) addRealGrade(deps, next.task.id, grade);
  };

  return {
    async tick() {
      if (busy) return;
      busy = true;
      try {
        await round();
      } finally {
        busy = false;
      }
    },
  };
}
