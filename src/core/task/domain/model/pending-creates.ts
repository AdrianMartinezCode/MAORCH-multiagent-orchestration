// What a turn's creates that are not committed yet hold (ADR 0067).

import type { TaskFacts } from "../../../gate/domain/model/gate-input.ts";

/**
 * The delegation facts with the turn's earlier creates counted: their tasks
 * as open, and what they hold as no longer there to hand out.
 */
export function withPendingCreates(
  facts: TaskFacts,
  creates: readonly { readonly budgetUsd?: number }[],
): TaskFacts {
  const held = creates.reduce((n, c) => n + (c.budgetUsd ?? 0), 0);
  return {
    ...facts,
    openTasks: (facts.openTasks ?? 0) + creates.length,
    ...(facts.budgetLeft !== undefined && {
      budgetLeft: facts.budgetLeft - held,
    }),
  };
}
