// Labels, the queue of judged items that still need one, and the calibration of
// each judge against them (ADR 0162 §5). The rules are in
// domain/model/{label-queue,calibration,judge}.ts; the rows are the store's.
import type { Clock } from "../../../core/shared/clock.ts";
import type { IdGenerator } from "../../../core/shared/id.generator.ts";
import { LabelError } from "../domain/errors/label.error.ts";
import {
  type CalibrationRow,
  type LabelQueueItem,
  calibrationRows as rowsOf,
} from "../domain/model/calibration.ts";
import { type Split, splitOf } from "../domain/model/judge.ts";
import {
  DEFAULT_QUEUE_LIMIT,
  type LabelQueueView,
  queueItems,
  queueSummary,
  unlabelledItems,
} from "../domain/model/label-queue.ts";
import type { EvalsStore } from "../ports/store.ts";

export {
  calibrationBasisLookup,
  calibrationLookup,
} from "../domain/model/calibration.ts";
export {
  DEFAULT_QUEUE_LIMIT,
  type LabelQueueView,
  QUEUE_VIEW_DEFAULT,
  QUEUE_VIEW_MAX,
} from "../domain/model/label-queue.ts";

export type LabelDeps = {
  store: Pick<
    EvalsStore,
    "addLabel" | "labels" | "judgedItems" | "taskRating" | "taskExists"
  >;
  ids: Pick<IdGenerator, "uuid">;
  clock: Pick<Clock, "now">;
  /** Whether `evals/rubrics/` has a rubric of this name. */
  hasRubric: (name: string) => boolean;
};

/** Writes the label of `by` for one task and rubric; answers with the task's split. */
export function recordLabel(
  deps: LabelDeps,
  label: {
    taskId: string;
    rubric: string;
    verdict: "pass" | "fail";
    by: string;
  },
): { split: Split } {
  if (label.verdict !== "pass" && label.verdict !== "fail") {
    throw new LabelError("verdict", "verdict must be pass or fail");
  }
  if (!deps.hasRubric(label.rubric)) {
    throw new LabelError("rubric", `rubric: no rubric ${label.rubric}`);
  }
  if (!deps.store.taskExists(label.taskId)) {
    throw new LabelError("task_id", `task_id: no task ${label.taskId}`);
  }
  const split = splitOf(label.taskId);
  deps.store.addLabel({
    id: deps.ids.uuid(),
    taskId: label.taskId,
    rubric: label.rubric,
    verdict: label.verdict,
    by: label.by,
    split,
    at: new Date(deps.clock.now()).toISOString(),
  });
  return { split };
}

/** The queue, cut to `limit` (domain/model/label-queue.ts). */
export function labelQueue(
  deps: LabelDeps,
  limit = DEFAULT_QUEUE_LIMIT,
): LabelQueueItem[] {
  return waiting(deps.store).slice(0, limit);
}

type QueueStore = Pick<EvalsStore, "labels" | "judgedItems" | "taskRating">;

/** The judged items the human has not labelled, in the store's order. */
const unlabelled = (store: Pick<QueueStore, "labels" | "judgedItems">) =>
  unlabelledItems(store.labels(), store.judgedItems({}));

/** How many items `labelQueue` holds, without reading any task's rating. */
export function labelCount(deps: {
  store: Pick<QueueStore, "labels" | "judgedItems">;
}): number {
  return unlabelled(deps.store).length;
}

/** Every item `labelQueue` holds, in its order. */
const waiting = (store: QueueStore): LabelQueueItem[] =>
  queueItems(unlabelled(store), (id) => store.taskRating(id));

/** What the evals team reads of the label queue. */
export function labelQueueView(
  deps: { store: QueueStore },
  opts: { limit?: number; hidden: (taskId: string) => boolean },
): LabelQueueView {
  return queueSummary(waiting(deps.store), opts);
}

/** The calibration of every judge (domain/model/calibration.ts), from the store's rows. */
export function calibrationRows(
  deps: { store: Pick<EvalsStore, "labels" | "judgedItems"> },
  rubric?: string,
): CalibrationRow[] {
  const labels = deps.store.labels(rubric);
  return rowsOf(
    labels,
    deps.store.judgedItems(rubric === undefined ? {} : { rubric }),
  );
}
