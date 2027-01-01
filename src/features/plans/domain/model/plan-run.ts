// Which run a plan tool call means (ADR 0120).

import type { Task } from "../../../../core/task/domain/model/task.ts";
import { TaskNotAboveError } from "../errors/task-not-above.error.ts";

/**
 * The run a plan belongs to: `taskId` when it is the caller's task or above
 * it; by default the caller's own task, or its parent when the caller is the
 * workflow's planner (the lead handed it the planning).
 */
export function runTask(
  /** The caller's task first, then those above it. */
  chain: readonly Task[],
  call: {
    own: string;
    agent: string;
    planner: string | undefined;
    taskId?: string | undefined;
  },
): string {
  const { own, agent, planner, taskId } = call;
  if (taskId !== undefined) {
    if (!chain.some((t) => t.id === taskId))
      throw new TaskNotAboveError(taskId);
    return taskId;
  }
  const parent = chain[1];
  if (agent === planner && parent) return parent.id;
  return own;
}
