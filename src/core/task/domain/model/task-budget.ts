// A task's budget (ADR 0067): what a parent still has to give and what a new
// task gets.
import { Task } from "./task.ts";

/** What the parent task still has to give: budget minus cost minus what open children hold. */
export function budgetLeft(
  parent: Task,
  children: readonly Task[],
): number | undefined {
  if (parent.budgetUsd === undefined) return undefined;
  const held = children
    .filter((c) => !Task.isFinal(c.state) && c.budgetUsd !== undefined)
    .reduce((sum, c) => sum + Math.max(0, (c.budgetUsd ?? 0) - c.costUsd), 0);
  return parent.budgetUsd - parent.costUsd - held;
}

const smallest = (...limits: (number | undefined)[]): number | undefined => {
  const given = limits.filter((n): n is number => n !== undefined);
  return given.length > 0 ? Math.min(...given) : undefined;
};

/**
 * A new task's budget: the smallest of the target's cap, what the parent has
 * left and the limits the caller asked for.
 */
export function newTaskBudget(
  cap: number | undefined,
  facts: { budgetLeft?: number },
  ...asked: (number | undefined)[]
): number | undefined {
  const held = smallest(cap, facts.budgetLeft);
  return smallest(
    held === undefined ? undefined : Math.max(0, held),
    ...asked,
  );
}
