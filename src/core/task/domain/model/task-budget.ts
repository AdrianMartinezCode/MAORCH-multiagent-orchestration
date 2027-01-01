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

/** What a task may still spend of its own budget; unlike `budgetLeft`, open children hold none of it. */
export function ownBudgetLeft(task: Task | null): number | undefined {
  if (task?.budgetUsd === undefined) return undefined;
  return Math.max(0, task.budgetUsd - task.costUsd);
}

/**
 * A new task's budget: the smallest of the target's cap, what the parent has
 * left and the limit the caller asked for.
 */
export function newTaskBudget(
  cap: number | undefined,
  facts: { budgetLeft?: number },
  asked?: number,
): number | undefined {
  const limits = [cap, facts.budgetLeft].filter(
    (n): n is number => n !== undefined,
  );
  const capped =
    limits.length > 0 ? Math.max(0, Math.min(...limits)) : undefined;
  return asked === undefined ? capped : Math.min(capped ?? asked, asked);
}

/** Whether the task a message belongs to has spent its budget. */
export function overBudget(task: Task | null): boolean {
  return task?.budgetUsd !== undefined && task.costUsd >= task.budgetUsd;
}
