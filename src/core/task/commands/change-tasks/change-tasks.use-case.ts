import { AnnounceEndedThreadsCommand } from "../../../message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import type { AnnounceEndedThreadsPort } from "../../../message/ports/in/announce-ended-threads.port.ts";
import type { EventPublisher } from "../../../shared/event.publisher.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import type { ApplyTaskChangesPort } from "../../ports/in/apply-task-changes.port.ts";
import type { ChangeTasksPort } from "../../ports/in/change-tasks.port.ts";
import { ApplyTaskChangesCommand } from "../apply-task-changes/apply-task-changes.command.ts";
import type { ChangeTasksCommand } from "./change-tasks.command.ts";

/** Applies ops in one transaction and announces what they queued and cancelled. */
export class ChangeTasksUseCase implements ChangeTasksPort {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly applyTaskChanges: ApplyTaskChangesPort,
    private readonly events: EventPublisher,
    private readonly announceEndedThreads: AnnounceEndedThreadsPort,
  ) {}

  execute({ changes }: ChangeTasksCommand): void {
    const { queued, cancelled } = this.unitOfWork.run(() =>
      this.applyTaskChanges.execute(new ApplyTaskChangesCommand(changes)),
    );
    this.announceEndedThreads.execute(
      new AnnounceEndedThreadsCommand(cancelled),
    );
    for (const message of queued) {
      this.events.publish({ type: "message_queued", message });
    }
  }
}
