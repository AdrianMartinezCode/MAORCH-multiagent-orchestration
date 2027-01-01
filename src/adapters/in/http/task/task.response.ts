// A task as the page gets it: with the workflow its input names and the step it
// is at, when it has them (ADR 0115).
import type { Task } from "../../../../core/task/domain/model/task.ts";
import type { RunLabel } from "../../../../core/workflow/domain/model/workflow-run.ts";

export type TaskResponse = Task & Partial<RunLabel>;

export const taskResponse = (
  task: Task,
  labels: ReadonlyMap<string, RunLabel>,
): TaskResponse => ({ ...task, ...labels.get(task.id) });
