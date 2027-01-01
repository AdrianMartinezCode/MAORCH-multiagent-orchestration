// What the report tools still use to tell a task something from the server
// (reports.ts). The tools of runs are in adapters/in/turn/run.tools.ts.
import { ApplyTaskChangesCommand } from "../../../../../core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import { Task } from "../../../../../core/task/domain/model/task.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";

/**
 * Tells the task of `thread` a message from `evals:<source>` (a report's
 * verdict), in its thread so that it wakes its agent. A thread that
 * is not a task's, or a task already over, gets nothing.
 */
export function tellThread(
  deps: Pick<FeatureDeps, "store" | "tasks" | "events">,
  thread: string,
  source: string,
  message: string,
) {
  const taskId = Task.idOf(thread);
  if (!taskId) return;
  const { queued } = deps.store.transaction(() =>
    deps.tasks.applyTaskChanges.execute(
      new ApplyTaskChangesCommand([
        { op: "reply", taskId, from: `evals:${source}`, message },
      ]),
    ),
  );
  for (const m of queued)
    deps.events?.publish({ type: "message_queued", message: m });
}
