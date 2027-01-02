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
