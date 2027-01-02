// Weekly judging (ADR 0227): which week is judged, how far each of its items is,
// which one is next and when the week is over. An item's state follows from the
// stored judge rows, so only a finished week is stored. Pure.
import type { RealJudgeRow } from "./eval-result.ts";
import { weekOf } from "./iso-week.ts";
import {
  JUDGE_TASK_FAILED,
  type JudgeGrade,
  judgeGraderParts,
} from "./judge.ts";
import type { ItemPick } from "./judge-sample.ts";

/** The requester of the weekly judge tasks: their cost is the week's cap. */
export const WEEKLY_REQUESTER = "evals:judge-weekly";
/** What the judging of one week may spend. */
export const WEEKLY_CAP_USD = 5;
/** Judge tasks an item gets when they fail, before it stays `unknown`. */
export const WEEKLY_TRIES = 3;

/** How long the call that made a judge task has, after its end, to write its row. */
export const OWN_ROW_MS = 60_000;

/**
 * Whether the row of this grade is still the business of the other call that
 * made its judge task. Past `OWN_ROW_MS` that call is taken to be gone.
 */
export const leftToItsMaker = (
  { heldBy }: Pick<JudgeGrade, "heldBy">,
  now: number,
): boolean =>
  heldBy !== undefined &&
  heldBy.requestedBy !== WEEKLY_REQUESTER &&
  (heldBy.endedAt === null || now - Date.parse(heldBy.endedAt) < OWN_ROW_MS);

/**
 * What a reason is compared by. A failed judge task's is the task it names,
 * without the state: two calls that waited on it may have seen two states.
 */
const answerOf = (reason: string | null): string | null =>
  reason?.startsWith(`${JUDGE_TASK_FAILED} `)
    ? reason.slice(0, reason.lastIndexOf(" "))
    : reason;

/** Whether `rows` already hold this very answer on the task. */
export const holdsGrade = (
  rows: readonly RealJudgeRow[],
  taskId: string,
  grade: Pick<JudgeGrade, "grader" | "verdict" | "reason">,
): boolean =>
  rows.some(
    (r) =>
      r.taskId === taskId &&
      r.grader === grade.grader &&
      r.verdict === grade.verdict &&
      answerOf(r.reason) === answerOf(grade.reason),
  );

/** An ISO week named by its Monday, its bounds and when the next judging starts. */
export type Week = {
  week: string;
  /** Monday 00:00 UTC, included. */
  since: string;
  /** The next Monday 00:00 UTC, excluded. */
  until: string;
  nextAt: string;
};

export type WeekItem = ItemPick & {
  state: "pending" | "done" | "failed";
  /** Judge tasks that failed on it since the week ended. */
  tries: number;
};

export type WeekCounts = {
  items: number;
  /** Items that are not asked again. */
  done: number;
  /** Items given up after their tries. */
  failed: number;
};

/** A finished week (`eval_judge_weeks`). */
export type JudgeWeek = WeekCounts & { week: string; finishedAt: string };

/** Which week is being or was last judged, and how far it is. */
export type JudgingStatus = WeekCounts & {
  /** The Monday of that week; null before the first one. */
  week: string | null;
  finished: boolean;
  /** The week ended at its cap, with items not done. */
  capped: boolean;
  /** When the next week's judging starts. */
  nextAt: string;
};

const WEEK_MS = 7 * 86_400_000;
/** Sums of cents drift in floating point; the cap is met within this. */
const CAP_EPSILON = 1e-9;

/** The last full ISO week at `now`. */
export function lastFullWeek(now: number): Week {
  const monday = Date.parse(weekOf(new Date(now).toISOString()));
  const at = (ms: number) => new Date(ms).toISOString();
  return {
    week: weekOf(at(monday - WEEK_MS)),
    since: at(monday - WEEK_MS),
    until: at(monday),
    nextAt: at(monday + WEEK_MS),
  };
}

/**
 * How far each pick of the week ending at `until` is. A verdict at the rubric's
 * version in `shas` is never asked again, and an `unknown` only when its judge
 * task failed or was never made. A pick whose rubric has no version is dropped.
 */
export function weekItems(
  picks: readonly ItemPick[],
  rows: readonly RealJudgeRow[],
  shas: ReadonlyMap<string, string>,
  until: string,
): WeekItem[] {
  const byPair = new Map<string, RealJudgeRow[]>();
  for (const row of rows) {
    const parts = judgeGraderParts(row.grader);
    if (!parts || shas.get(parts.rubric) !== parts.sha) continue;
    const key = `${row.taskId}\0${parts.rubric}`;
    const of = byPair.get(key);
    if (of) of.push(row);
    else byPair.set(key, [row]);
  }
  return picks.flatMap((pick): WeekItem[] => {
    if (!shas.has(pick.rubric)) return [];
    const all = byPair.get(`${pick.task.id}\0${pick.rubric}`) ?? [];
    const later = all.filter((r) => r.createdAt >= until);
    const failures = later.filter((r) =>
      r.reason?.startsWith(JUDGE_TASK_FAILED),
    );
    // Two calls that waited on one judge task both wrote its failure: its
    // reason names the task. A task that was never made has no name.
    const tries = new Set(
      failures.map((r, i) =>
        r.reason?.startsWith(`${JUDGE_TASK_FAILED} `) ? answerOf(r.reason) : i,
      ),
    ).size;
    const answered =
      all.some((r) => r.verdict !== "unknown") ||
      later.length > failures.length;
    const state = answered
      ? "done"
      : tries >= WEEKLY_TRIES
        ? "failed"
        : "pending";
    return [{ ...pick, state, tries }];
  });
}

export const countWeek = (items: readonly WeekItem[]): WeekCounts => ({
  items: items.length,
  done: items.filter((i) => i.state === "done").length,
  failed: items.filter((i) => i.state === "failed").length,
});

/** The pending item with the fewest tries, so a failing one holds no other back. */
export const nextWeekItem = (items: readonly WeekItem[]): WeekItem | null =>
  items
    .filter((i) => i.state === "pending")
    .sort((a, b) => a.tries - b.tries)[0] ?? null;

export const weekCapReached = (spentUsd: number): boolean =>
  spentUsd >= WEEKLY_CAP_USD - CAP_EPSILON;

/** The status of a finished week, or of none when no week has finished yet. */
export function storedStatus(
  stored: JudgeWeek | null,
  nextAt: string,
): JudgingStatus {
  if (!stored) {
    return {
      week: null,
      items: 0,
      done: 0,
      failed: 0,
      finished: false,
      capped: false,
      nextAt,
    };
  }
  const { week, items, done, failed } = stored;
  const capped = done + failed < items;
  return { week, items, done, failed, finished: true, capped, nextAt };
}
