import type { RecordTaskEventPort } from "../../ports/in/record-task-event.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { RecordTaskEventCommand } from "./record-task-event.command.ts";

/** Appends one event to a task. */
export class RecordTaskEventUseCase implements RecordTaskEventPort {
  constructor(private readonly tasks: Pick<TaskRepository, "append">) {}

  execute({ taskId, type, data }: RecordTaskEventCommand): void {
    this.tasks.append(taskId, type, data);
  }
}
