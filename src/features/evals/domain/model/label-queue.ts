// The queue of judged items that still need the human's label (ADR 0162 §5), and
// what the evals team reads of it (ADR 0168 §6). Pure: the resolved labels, the
// judge rows and the task ratings are given.
import type { LabelQueueItem } from "./calibration.ts";
import { cutMiddle } from "./judge.ts";
import type { JudgedItem } from "./judged-item.ts";
import type { ResolvedLabel } from "./label.ts";
import type { FactRating } from "./scorecard-fact.ts";

export const DEFAULT_QUEUE_LIMIT = 50;
export const QUEUE_VIEW_DEFAULT = 10;
export const QUEUE_VIEW_MAX = 50;
const REASON_CAP = 300;

/** The task's rating points the other way from the judge's verdict. It speaks
 * for the whole result, so it only counts against the `overall` rubric. */
const disagrees = (
  rubric: string,
  verdict: LabelQueueItem["verdict"],
  feedback: LabelQueueItem["feedback"],
): boolean =>
  rubric === "overall" &&
  ((feedback === "good" && verdict === "fail") ||
    (feedback === "bad" && verdict === "pass"));

/** The judged items the human has not labelled, in the order given. */
export function unlabelledItems(
  labels: readonly ResolvedLabel[],
  judged: readonly JudgedItem[],
): JudgedItem[] {
  const humans = new Set(
    labels
      .filter((l) => l.by === "human")
      .map((l) => `${l.taskId}\0${l.rubric}`),
  );
  return judged.filter((j) => !humans.has(`${j.taskId}\0${j.rubric}`));
}

/**
 * The queue of `unlabelled` items: where the judge and the task's feedback
 * disagree come first, then the newest. A label by feedback or by an agent does
 * not take an item out: only the human's does. `rating` is asked once per task.
 */
export function queueItems(
  unlabelled: readonly JudgedItem[],
  rating: (taskId: string) => FactRating | null,
): LabelQueueItem[] {
  const ratings = new Map<string, FactRating | null>();
  const items: LabelQueueItem[] = [];
  for (const j of unlabelled) {
    if (!ratings.has(j.taskId)) ratings.set(j.taskId, rating(j.taskId));
    const feedback = ratings.get(j.taskId) ?? null;
    items.push({
      taskId: j.taskId,
      agent: j.agent,
      rubric: j.rubric,
      rubricSha: j.rubricSha,
      judgeModel: j.judgeModel,
      verdict: j.verdict,
      reason: j.reason,
      feedback,
      disagrees: disagrees(j.rubric, j.verdict, feedback),
      at: j.at,
    });
  }
  return items.sort(
    (a, b) =>
      Number(b.disagrees) - Number(a.disagrees) || b.at.localeCompare(a.at),
  );
}

export type LabelQueueView = {
  /** Items waiting for the human's label. */
  total: number;
  /** Waiting items per rubric, most first; `disagreeing` is those the task's rating contradicts. */
  byRubric: { rubric: string; count: number; disagreeing: number }[];
  /** The longest waiting ones, oldest first. */
  oldest: {
    taskId: string;
    agent: string;
    rubric: string;
    verdict: LabelQueueItem["verdict"];
    reason: string | null;
    feedback: LabelQueueItem["feedback"];
    disagrees: boolean;
    at: string;
  }[];
};

/**
 * What the evals team reads of the label queue: counts by rubric and the oldest
 * items. `hidden` names the tasks left out whole, so a trial of a held-out run is
 * neither counted nor listed (ADR 0167).
 */
export function queueSummary(
  queue: readonly LabelQueueItem[],
  opts: { limit?: number; hidden: (taskId: string) => boolean },
): LabelQueueView {
  const items = queue.filter((i) => !opts.hidden(i.taskId));
  const rubrics = new Map<string, { count: number; disagreeing: number }>();
  for (const i of items) {
    const r = rubrics.get(i.rubric) ?? { count: 0, disagreeing: 0 };
    r.count++;
    if (i.disagrees) r.disagreeing++;
    rubrics.set(i.rubric, r);
  }
  const oldest = [...items]
    .sort((a, b) => a.at.localeCompare(b.at) || (a.taskId < b.taskId ? -1 : 1))
    .slice(0, opts.limit ?? QUEUE_VIEW_DEFAULT)
    .map((i) => ({
      taskId: i.taskId,
      agent: i.agent,
      rubric: i.rubric,
      verdict: i.verdict,
      reason: i.reason === null ? null : cutMiddle(i.reason, REASON_CAP),
      feedback: i.feedback,
      disagrees: i.disagrees,
      at: i.at,
    }));
  return {
    total: items.length,
    byRubric: [...rubrics]
      .map(([rubric, r]) => ({ rubric, ...r }))
      .sort((a, b) => b.count - a.count || a.rubric.localeCompare(b.rubric)),
    oldest,
  };
}
