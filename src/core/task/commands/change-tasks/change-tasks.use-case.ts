import type { EventPublisher } from "../../../../ports/events.ts";
import type { CancelRegistry } from "../../../app/cancel.ts";
import { emitCancelled } from "../../../app/dismiss.ts";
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
    private readonly events?: EventPublisher,
    /** Running turns, so a cancel stops them (ADR 0058). */
    private readonly cancels?: CancelRegistry,
  ) {}

  execute({ changes }: ChangeTasksCommand): void {
    const { queued, cancelled } = this.unitOfWork.run(() =>
      this.applyTaskChanges.execute(new ApplyTaskChangesCommand(changes)),
    );
    emitCancelled(
      {
        ...(this.events && { events: this.events }),
        ...(this.cancels && { cancels: this.cancels }),
      },
      cancelled,
    );
    for (const message of queued) {
      this.events?.emit({ type: "message_queued", message });
    }
  }
}
