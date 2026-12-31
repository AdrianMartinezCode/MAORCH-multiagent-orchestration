import type { EndedThread } from "../../../message/domain/model/ended-thread.ts";
import type { EventPublisher } from "../../../shared/event.publisher.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import { Task } from "../../domain/model/task.ts";
import type { CancelSubtasksPort } from "../../ports/in/cancel-subtasks.port.ts";
import type { CancelThreadTaskPort } from "../../ports/in/cancel-thread-task.port.ts";
import type { MoveTaskPort } from "../../ports/in/move-task.port.ts";
import type { NotifyTaskCallerPort } from "../../ports/in/notify-task-caller.port.ts";
import { CancelSubtasksCommand } from "../cancel-subtasks/cancel-subtasks.command.ts";
import { MoveTaskCommand } from "../move-task/move-task.command.ts";
import { NotifyTaskCallerCommand } from "../notify-task-caller/notify-task-caller.command.ts";
import type { CancelThreadTaskCommand } from "./cancel-thread-task.command.ts";

/**
 * When the human cancels a task's thread (ADR 0058): the task is canceled,
 * an agent caller told, and the tasks below it canceled (ADR 0090). Returns
 * the subtasks' threads it cancelled.
 */
export class CancelThreadTaskUseCase implements CancelThreadTaskPort {
  constructor(
    private readonly moveTask: MoveTaskPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly events: EventPublisher,
    private readonly cancelSubtasks: CancelSubtasksPort,
    private readonly notifyTaskCaller: NotifyTaskCallerPort,
  ) {}

  execute({ thread }: CancelThreadTaskCommand): EndedThread[] {
    const id = Task.idOf(thread);
    if (!id) return [];
    const { notice, subtasks } = this.unitOfWork.run(() => {
      const task = this.moveTask.execute(
        new MoveTaskCommand(id, "canceled", { error: "canceled by the human" }),
      );
      return {
        notice: task
          ? this.notifyTaskCaller.execute(new NotifyTaskCallerCommand(task))
          : null,
        subtasks: this.cancelSubtasks.execute(new CancelSubtasksCommand(id)),
      };
    });
    if (notice)
      this.events.publish({ type: "message_queued", message: notice });
    return subtasks;
  }
}
