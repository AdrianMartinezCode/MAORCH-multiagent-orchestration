// A task run's budget with the Agent SDK (ADR 0079): where it is first
// stopped, and what the agent is told.

import type { TaskRepository } from "../../../core/task/ports/out/task.repository.ts";

/** Share of a task's budget held back so a run stopped at its soft limit can still finish (ADR 0079). */
export const WRAP_UP_SHARE = 0.2;

/** Where a task's run is first stopped: its budget less the wrap-up share. */
export const softBudget = (budget: number) => budget * (1 - WRAP_UP_SHARE);

/** Told to the agent before a task's run, so it can size its work. */
export const budgetNote = (budget: number) =>
  `[runtime] This task has $${budget.toFixed(2)} left to spend. When most of it is spent you will be stopped and asked to finish.`;

/** Sent when a task's run hits its soft limit (ADR 0079). */
export const WRAP_UP_PROMPT =
  "[runtime] This task's budget is nearly spent. Start no new searches, subagents or other new work. Finish now with what you already have: write your result, and say clearly what is missing or unchecked.";

/** What the turn's task has left to spend, when it has a budget (ADR 0067). */
export function budgetLeft(
  tasks: Pick<TaskRepository, "ofThread">,
  thread: string,
): number | undefined {
  const task = tasks.ofThread(thread);
  if (task?.budgetUsd === undefined) return undefined;
  return Math.max(0, task.budgetUsd - task.costUsd);
}
