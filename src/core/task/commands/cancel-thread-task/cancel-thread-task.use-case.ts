import type { EventPublisher } from "../../../../ports/events.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import type { CancelledThread } from "../../domain/model/task-change.ts";
import type { CancelSubtasksPort } from "../../ports/in/cancel-subtasks.port.ts";
import type { CancelThreadTaskPort } from "../../ports/in/cancel-thread-task.port.ts";
import type { NotifyTaskCallerPort } from "../../ports/in/notify-task-caller.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { CancelThreadTaskCommand } from "./cancel-thread-task.command.ts";

export class CancelThreadTaskUseCase implements CancelThreadTaskPort {
  constructor(
    readonly tasks: TaskRepository,
    readonly unitOfWork: UnitOfWork,
    readonly events: EventPublisher,
    readonly cancelSubtasks: CancelSubtasksPort,
    readonly notifyTaskCaller: NotifyTaskCallerPort,
  ) {}

  execute(_: CancelThreadTaskCommand): CancelledThread[] {
    throw new Error("not implemented");
  }
}
