import { AnnounceEndedThreadsCommand } from "../../../core/message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import { ApplyTaskChangesCommand } from "../../../core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import { Task } from "../../../core/task/domain/model/task.ts";
import { PluginError } from "../domain/plugin.ts";
import { entryOf, type PluginsDeps } from "./deps.ts";

/** The error of a task cancelled by a removal, and of its subtasks. */
export const PLUGIN_REMOVED = "plugin removed";

/**
 * Forgets the plugin (ADR 0154, decision 6). Its repo and the memory notes of
 * its agents stay. While an agent of the plugin has an open task it refuses,
 * naming the tasks, unless `force`: then those tasks and their subtasks are
 * cancelled with reason `plugin removed`.
 */
export function unregister(
  deps: PluginsDeps,
  id: string,
  opts: { force?: boolean },
): { id: string; cancelled: string[] } {
  entryOf(deps, id);
  const { store } = deps.tasks;
  const open = store.tasks
    .list({ limit: 1_000_000 })
    .filter((t) => t.agent.startsWith(`${id}.`) && !Task.isFinal(t.state))
    .map((t) => t.id);
  if (open.length > 0 && !opts.force) {
    throw new PluginError(
      "open_tasks",
      `plugin '${id}' has open tasks: ${open.join(", ")}. Wait for them, or remove with --force to cancel them`,
      open,
    );
  }
  const { queued, cancelled } = store.transaction(() =>
    deps.tasks.applyTaskChanges.execute(
      new ApplyTaskChangesCommand(
        open.map((taskId) => ({
          op: "cancel" as const,
          taskId,
          by: "human" as const,
          reason: PLUGIN_REMOVED,
        })),
      ),
    ),
  );
  deps.tasks.announceEndedThreads.execute(
    new AnnounceEndedThreadsCommand(cancelled),
  );
  for (const message of queued) {
    deps.tasks.events?.publish({ type: "message_queued", message });
  }
  deps.registry.write(deps.registry.read().filter((e) => e.id !== id));
  return { id, cancelled: open };
}
