// The view of automatic labelling (L2): every judged item with its state, and
// which of them the dispatcher may take. The rules are in
// domain/model/labelling-item.ts; the rows are the store's.
import type { Clock } from "../../../core/shared/clock.ts";
import { startOfDay } from "../domain/model/label-job.ts";
import {
  type LabellingItem,
  type LabellingState,
  type LabellingView,
  labellable,
  labellingCounts,
  labellingItems,
  labellingPage,
} from "../domain/model/labelling-item.ts";
import type { EvalsStore } from "../ports/store.ts";

export {
  DEFAULT_LABELLING_LIMIT,
  dispatchable,
  type LabellingView,
  MAX_LABELLING_LIMIT,
} from "../domain/model/labelling-item.ts";

export type LabellingDeps = {
  store: Pick<
    EvalsStore,
    | "labels"
    | "judgedItems"
    | "labelJobs"
    | "taskRating"
    | "labellingSettings"
    | "labellingSpend"
  >;
  clock: Pick<Clock, "now">;
  /** The current version of a rubric; null when `evals/rubrics/` has none of that name. */
  rubricSha: (rubric: string) => string | null;
  /** Whether a run of the holdout suite made the task (ADR 0167). */
  heldOut: (taskId: string) => boolean;
  /** What a task has cost; null when there is no such task. */
  taskCost: (taskId: string) => number | null;
  /** Whether the agent is a labeller (`isLabeller`). */
  labeller: (agent: string) => boolean;
};

export type LabellingQuery = {
  state?: LabellingState;
  rubric?: string;
  limit?: number;
  offset?: number;
};

const memo = <T>(read: (key: string) => T): ((key: string) => T) => {
  const seen = new Map<string, T>();
  return (key) => {
    if (!seen.has(key)) seen.set(key, read(key));
    return seen.get(key) as T;
  };
};

/** Every judged item, of one rubric when named, in the view's order. */
export function allLabellingItems(
  deps: LabellingDeps,
  rubric?: string,
): LabellingItem[] {
  const { store } = deps;
  return labellingItems({
    judged: labellable(
      store.judgedItems(rubric === undefined ? {} : { rubric }),
      deps.labeller,
    ),
    labels: store.labels(rubric),
    jobs: store.labelJobs(),
    rubricSha: memo(deps.rubricSha),
    heldOut: memo(deps.heldOut),
    feedback: memo((id) => store.taskRating(id)),
    cost: deps.taskCost,
  });
}

/** `GET /api/evals/labelling`. The counts cover the rubric asked for, in every state. */
export function labellingView(
  deps: LabellingDeps,
  query: LabellingQuery = {},
): LabellingView {
  const all = allLabellingItems(deps, query.rubric);
  const settings = deps.store.labellingSettings();
  return {
    settings,
    today: {
      spentUsd: deps.store.labellingSpend(startOfDay(deps.clock.now())),
      capUsd: settings.dailyUsd,
    },
    counts: labellingCounts(all),
    items: labellingPage(all, query),
  };
}
