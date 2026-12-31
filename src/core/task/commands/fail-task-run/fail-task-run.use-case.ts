import type { EventPublisher } from "../../../../ports/events.ts";
import type { MessageQueue } from "../../../../ports/store/queue.ts";
import type { ThreadQueries } from "../../../../ports/store/thread.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import type { FailTaskPort } from "../../ports/in/fail-task.port.ts";
import type { FailTaskRunPort } from "../../ports/in/fail-task-run.port.ts";
import type { NotifyTaskCallerPort } from "../../ports/in/notify-task-caller.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { FailTaskRunCommand } from "./fail-task-run.command.ts";

export class FailTaskRunUseCase implements FailTaskRunPort {
  constructor(
    readonly tasks: TaskRepository,
    readonly queue: Pick<MessageQueue, "maxAttempts" | "get" | "fail">,
    readonly threads: Pick<ThreadQueries, "threadMessages">,
    readonly unitOfWork: UnitOfWork,
    readonly events: EventPublisher,
    readonly failTask: FailTaskPort,
    readonly notifyTaskCaller: NotifyTaskCallerPort,
  ) {}

  execute(_: FailTaskRunCommand): void {
    throw new Error("not implemented");
  }
}
