// The money of a run at its start (docs/plan/workflow-graphs/w4-engine.md,
// "At the start").

/** Above this a start needs an approval, unless the server is told otherwise. */
export const RUN_APPROVAL_LIMIT_USD = 10;

/** The smallest of the limits that are given; undefined when none is. */
export function smallestLimit(
  ...limits: readonly (number | undefined)[]
): number | undefined {
  const given = limits.filter((n): n is number => n !== undefined);
  return given.length > 0 ? Math.min(...given) : undefined;
}

export type OpenRunMoney = {
  /** The run's own budget; absent when it was given none. */
  readonly budgetUsd?: number | undefined;
  /** What it and the runs nested in it have spent. */
  readonly spentUsd: number;
};

/** The money of a run that another one is nested in. */
export type RunMoney = {
  readonly id: string;
  /** The run's own budget; absent when it was given none. */
  readonly budgetUsd?: number | undefined;
  /** What it and the runs nested in it have spent. */
  readonly spentUsd: number;
  /** What its open steps may still spend, but for the one that leads down. */
  readonly promisedUsd: number;
};

/** What of its budget is neither spent nor promised; no limit without one. */
export function freeUsd({
  budgetUsd,
  spentUsd,
  promisedUsd,
}: RunMoney): number {
  if (budgetUsd === undefined) return Number.POSITIVE_INFINITY;
  const cents = (budgetUsd - spentUsd - promisedUsd) * 100;
  return Math.max(0, Math.floor(cents + 1e-6) / 100);
}

/**
 * Which run above is to be raised first, and by how much, so that a nested run
 * may still spend `restUsd`: the outermost that has not enough to spare, once
 * those below it are raised as far as they lack. `above` is nearest first.
 */
export function shortAbove(
  restUsd: number,
  above: readonly RunMoney[],
): { readonly id: string; readonly usd: number } | undefined {
  let need = restUsd;
  let short: { id: string; usd: number } | undefined;
  for (const { id, budgetUsd, spentUsd, promisedUsd } of above) {
    if (budgetUsd === undefined) continue;
    const cents = (spentUsd + promisedUsd + need - budgetUsd) * 100;
    const missing = Math.max(0, Math.ceil(cents - 1e-6) / 100);
    if (missing > 0) short = { id, usd: missing };
    // What the run above that one would then have promised it.
    need = Math.max(0, budgetUsd + missing - spentUsd);
  }
  return short;
}

/**
 * What a new run of `usd` and the open runs of the same task may spend
 * together: never more than the task has left.
 */
export function togetherUsd(
  usd: number,
  open: readonly OpenRunMoney[],
  taskLeftUsd: number | undefined,
): number {
  const others = open.map(({ budgetUsd, spentUsd }) => {
    const limit = smallestLimit(budgetUsd, taskLeftUsd) ?? 0;
    return Math.max(0, limit - spentUsd);
  });
  const total = others.reduce((sum, n) => sum + n, usd);
  return smallestLimit(total, taskLeftUsd) ?? total;
}
