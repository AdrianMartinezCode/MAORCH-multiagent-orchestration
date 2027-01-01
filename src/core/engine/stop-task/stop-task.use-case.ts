import { TaskNotFoundError } from "../../task/domain/errors/task-not-found.error.ts";
import type { Task } from "../../task/domain/model/task.ts";
import type { TaskRepository } from "../../task/ports/out/task.repository.ts";
import { CancelThreadCommand } from "../cancel-thread/cancel-thread.command.ts";
import type { CancelThreadPort } from "../cancel-thread/cancel-thread.port.ts";
import type { StopTaskCommand } from "./stop-task.command.ts";
import type { StopTaskPort } from "./stop-task.port.ts";

/** Stopping a task is cancelling its thread, so the tasks below stop too. */
export class StopTaskUseCase implements StopTaskPort {
  constructor(
    private readonly tasks: Pick<TaskRepository, "get">,
    private readonly cancelThread: CancelThreadPort,
  ) {}

  execute({ taskId }: StopTaskCommand): Task {
    const { thread } = this.read(taskId);
    this.cancelThread.execute(new CancelThreadCommand(thread));
    return this.read(taskId);
  }

  private read(id: string): Task {
    const task = this.tasks.get(id);
    if (!task) {
      throw new TaskNotFoundError(id, { ofCaller: false, named: false });
    }
    return task;
  }
}
