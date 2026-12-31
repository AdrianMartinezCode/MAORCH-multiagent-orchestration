// A task's budget (ADR 0067): what a parent still has to give, what a new task
// gets and whether one has spent its own.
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

/** A new task's budget: the smaller of the target's cap and what the parent has left. */
export function newTaskBudget(
  cap: number | undefined,
  facts: { budgetLeft?: number },
): number | undefined {
  const limits = [cap, facts.budgetLeft].filter(
    (n): n is number => n !== undefined,
  );
  return limits.length > 0 ? Math.max(0, Math.min(...limits)) : undefined;
}

/** Whether the task a message belongs to has spent its budget. */
export function overBudget(task: Task | null): boolean {
  return task?.budgetUsd !== undefined && task.costUsd >= task.budgetUsd;
}
