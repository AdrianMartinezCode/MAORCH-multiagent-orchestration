// How the attempts of a run share its budget (docs/plan/workflow-graphs/
// w4-engine.md, "Budget"). All sums are in whole cents: money there is to give
// is rounded down, money spent or promised is rounded up.

export type BudgetState = {
  /** The run's own budget; absent when it was given none. */
  readonly budgetUsd?: number;
  /** What the run has spent. */
  readonly spentUsd: number;
  /** What the owner's task has not spent; absent when it has no budget. */
  readonly taskRestUsd?: number;
  /** What running tasks of the run may still spend. */
  readonly promisedUsd: number;
  /** In the order they became due. */
  readonly waiting: readonly {
    readonly id: string;
    /** The `budget_usd` of the node. */
    readonly budgetUsd?: number;
  }[];
};

export type Share = {
  readonly id: string;
  readonly waits: boolean;
  /** Absent when it waits, and when nothing limits it. */
  readonly usd?: number;
};

export type BudgetShares = {
  /** Under 5 cents are left for nodes: nothing new starts. */
  readonly ranOut: boolean;
  readonly shares: readonly Share[];
};

/** Under this many cents nothing new starts. */
const LEAST = 5;

// The small addend undoes what binary fractions lose: 0.29 * 100 is below 29.
const down = (usd: number): number => Math.floor(usd * 100 + 1e-6);
const up = (usd: number): number => Math.ceil(usd * 100 - 1e-6);

/** What the run may still spend, in cents; undefined when nothing limits it. */
function leftOf(state: BudgetState): number | undefined {
  const { budgetUsd, spentUsd, taskRestUsd } = state;
  const rests = [
    ...(budgetUsd === undefined ? [] : [down(budgetUsd) - up(spentUsd)]),
    ...(taskRestUsd === undefined ? [] : [down(taskRestUsd)]),
  ];
  return rests.length === 0 ? undefined : Math.max(0, Math.min(...rests));
}

/**
 * The cents of each attempt that gets some. Those with a budget of their own
 * are served first, in order. One that does not fit waits while money may still
 * come back, from a running task or from one served now; otherwise it takes
 * what is free. The others split the rest equally, as many as can get 5 cents.
 */
function split(
  waiting: BudgetState["waiting"],
  usable: number,
  promised: number,
): ReadonlyMap<string, number> {
  const cents = new Map<string, number>();
  let free = Math.max(0, usable - promised);
  let given = 0;
  for (const { id, budgetUsd } of waiting) {
    if (budgetUsd === undefined || free < LEAST) continue;
    const own = down(budgetUsd);
    if (own > free && promised + given > 0) continue;
    const share = Math.min(own, free);
    cents.set(id, share);
    free -= share;
    given += share;
  }
  const others = waiting.filter((w) => w.budgetUsd === undefined);
  const served = Math.min(others.length, Math.floor(free / LEAST));
  for (const { id } of others.slice(0, served)) {
    cents.set(id, Math.floor(free / served));
  }
  return cents;
}

export function budgetShares(state: BudgetState): BudgetShares {
  const left = leftOf(state);
  if (left === undefined) {
    const shares = state.waiting.map(({ id, budgetUsd }) =>
      budgetUsd === undefined
        ? { id, waits: false }
        : { id, waits: false, usd: budgetUsd },
    );
    return { ranOut: false, shares };
  }
  // A tenth of what is left is kept for the owner's turns.
  const usable = left - Math.ceil(left / 10);
  const cents = split(state.waiting, usable, up(state.promisedUsd));
  const shares = state.waiting.map(({ id }) => {
    const share = cents.get(id);
    return share ? { id, waits: false, usd: share / 100 } : { id, waits: true };
  });
  return { ranOut: usable < LEAST, shares };
}
