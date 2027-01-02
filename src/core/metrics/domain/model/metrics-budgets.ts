import type { Facts } from "./metrics-facts.ts";

export type BudgetRow = { task: string; costUsd: number; budgetUsd: number };

/** Tasks in range that have a budget, the most spent first. */
export function metricsBudgets(facts: Facts): BudgetRow[] {
  return facts.tasks
    .flatMap((k) =>
      k.inRange && k.budgetUsd !== null
        ? [{ task: k.id, costUsd: k.costUsd, budgetUsd: k.budgetUsd }]
        : [],
    )
    .sort((a, b) => b.costUsd - a.costUsd || a.task.localeCompare(b.task));
}
