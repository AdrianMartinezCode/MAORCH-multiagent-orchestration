import { AnnounceEndedThreadsCommand } from "../../../core/message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import { ApplyTaskChangesCommand } from "../../../core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import {
  openPluginTasks,
  removalChanges,
  requireRemovable,
  withoutEntry,
} from "../domain/model/plugin.ts";
import { entryOf, type PluginsDeps } from "./deps.ts";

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
  const open = openPluginTasks(store.tasks.list({ limit: 1_000_000 }), id);
  requireRemovable(id, open, opts.force);
  const { queued, cancelled } = store.transaction(() =>
    deps.tasks.applyTaskChanges.execute(
      new ApplyTaskChangesCommand(removalChanges(open)),
    ),
  );
  deps.tasks.announceEndedThreads.execute(
    new AnnounceEndedThreadsCommand(cancelled),
  );
  for (const message of queued) {
    deps.tasks.events?.publish({ type: "message_queued", message });
  }
  deps.registry.write(withoutEntry(deps.registry.read(), id));
  return { id, cancelled: open };
}
