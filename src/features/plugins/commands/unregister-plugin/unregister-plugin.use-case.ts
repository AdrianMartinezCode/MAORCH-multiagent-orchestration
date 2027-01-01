// Forgets a plugin (ADR 0154, decision 6). Its repo and the memory notes of its
// agents stay. While an agent of the plugin has an open task it refuses, unless
// `force`: then those tasks and their subtasks are cancelled.
import { AnnounceEndedThreadsCommand } from "../../../../core/message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import type { AnnounceEndedThreadsPort } from "../../../../core/message/ports/in/announce-ended-threads.port.ts";
import type { EventPublisher } from "../../../../core/shared/event.publisher.ts";
import type { UnitOfWork } from "../../../../core/shared/unit-of-work.ts";
import { ApplyTaskChangesCommand } from "../../../../core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import type { ApplyTaskChangesPort } from "../../../../core/task/ports/in/apply-task-changes.port.ts";
import type { ListTasksPort } from "../../../../core/task/ports/in/list-tasks.port.ts";
import { ListTasksQuery } from "../../../../core/task/queries/list-tasks/list-tasks.query.ts";
import {
  entryOf,
  openPluginTasks,
  removalChanges,
  requireRemovable,
  withoutEntry,
} from "../../domain/model/plugin.ts";
import type { UnregisterPluginPort } from "../../ports/in/unregister-plugin.port.ts";
import type { PluginEntryRepository } from "../../ports/out/plugin-entry.repository.ts";
import type { UnregisterPluginCommand } from "./unregister-plugin.command.ts";

/** Every open task there is, not a page of them. */
const ALL_TASKS = 1_000_000;

export class UnregisterPluginUseCase implements UnregisterPluginPort {
  constructor(
    private readonly registry: PluginEntryRepository,
    private readonly listTasks: ListTasksPort,
    private readonly applyTaskChanges: ApplyTaskChangesPort,
    private readonly announceEndedThreads: AnnounceEndedThreadsPort,
    private readonly unitOfWork: UnitOfWork,
    /** Where the server's event bus is; the CLI has none. */
    private readonly events?: EventPublisher,
  ) {}

  execute({ id, force }: UnregisterPluginCommand) {
    entryOf(this.registry.read(), id);
    const open = openPluginTasks(
      this.listTasks.execute(
        new ListTasksQuery("human", true, true, ALL_TASKS),
      ),
      id,
    );
    requireRemovable(id, open, force);
    const { queued, cancelled } = this.unitOfWork.run(() =>
      this.applyTaskChanges.execute(
        new ApplyTaskChangesCommand(removalChanges(open)),
      ),
    );
    this.announceEndedThreads.execute(
      new AnnounceEndedThreadsCommand(cancelled),
    );
    for (const message of queued) {
      this.events?.publish({ type: "message_queued", message });
    }
    this.registry.write(withoutEntry(this.registry.read(), id));
    return { id, cancelled: open };
  }
}
