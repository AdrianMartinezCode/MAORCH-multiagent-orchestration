// A task as the page gets it: with the workflow its input names and the step it
// is at, when it has them (ADR 0115).
import type { Task } from "../../../../core/task/domain/model/task.ts";
import type { RunLabel } from "../../../../core/workflow/domain/model/workflow-run.ts";

export type TaskResponse = Omit<Task, "requestedBudgetUsd"> &
  Partial<RunLabel> & {
    /** As the MCP answers name it; only when the task's creator gave one. */
    requested_budget_usd?: number;
  };

export const taskResponse = (
  { requestedBudgetUsd, ...task }: Task,
  labels: ReadonlyMap<string, RunLabel>,
): TaskResponse => ({
  ...task,
  ...(requestedBudgetUsd !== undefined && {
    requested_budget_usd: requestedBudgetUsd,
  }),
  ...labels.get(task.id),
});
