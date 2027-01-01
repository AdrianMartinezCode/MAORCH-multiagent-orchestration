// The task of the trigger's thread as a call sees it. One mapping for native and
// code turns and the agentbus endpoint.
import type { Task } from "../../task/domain/model/task.ts";
import type { TaskContext } from "./tool-call-context.ts";

/** A thread's task, with the workspace stored at create time. */
export function taskContextOf(task: Task | null): TaskContext | undefined {
  if (!task) return undefined;
  return {
    id: task.id,
    ...(task.workspace && { workspace: task.workspace }),
  };
}
