import { Task } from "../../domain/model/task.ts";
import type { CancelSubtasksPort } from "../../ports/in/cancel-subtasks.port.ts";
import type {
  CancelledThreadTask,
  CancelThreadTaskPort,
} from "../../ports/in/cancel-thread-task.port.ts";
import type { MoveTaskPort } from "../../ports/in/move-task.port.ts";
import type { NotifyTaskCallerPort } from "../../ports/in/notify-task-caller.port.ts";
import { CancelSubtasksCommand } from "../cancel-subtasks/cancel-subtasks.command.ts";
import { MoveTaskCommand } from "../move-task/move-task.command.ts";
import { NotifyTaskCallerCommand } from "../notify-task-caller/notify-task-caller.command.ts";
import type { CancelThreadTaskCommand } from "./cancel-thread-task.command.ts";

/**
 * When the human cancels a task's thread (ADR 0058): the task is canceled,
 * an agent caller told, and the tasks below it canceled (ADR 0090). Runs
 * inside the caller's transaction: it publishes nothing and returns what the
 * caller publishes after the commit.
 */
export class CancelThreadTaskUseCase implements CancelThreadTaskPort {
  constructor(
    private readonly moveTask: MoveTaskPort,
    private readonly cancelSubtasks: CancelSubtasksPort,
    private readonly notifyTaskCaller: NotifyTaskCallerPort,
  ) {}

  execute({ thread }: CancelThreadTaskCommand): CancelledThreadTask {
    const id = Task.idOf(thread);
    if (!id) return { notice: null, subtasks: [] };
    const task = this.moveTask.execute(
      new MoveTaskCommand(id, "canceled", { error: "canceled by the human" }),
    );
    return {
      notice: task
        ? this.notifyTaskCaller.execute(new NotifyTaskCallerCommand(task))
        : null,
      subtasks: this.cancelSubtasks.execute(new CancelSubtasksCommand(id)),
    };
  }
}
