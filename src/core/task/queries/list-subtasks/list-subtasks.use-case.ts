import { taskLine } from "../../domain/model/task-view.ts";
import type { ListSubtasksPort } from "../../ports/in/list-subtasks.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { ListSubtasksQuery } from "./list-subtasks.query.ts";

/** The tasks a task created, oldest first. */
export class ListSubtasksUseCase implements ListSubtasksPort {
  constructor(private readonly tasks: Pick<TaskRepository, "children">) {}

  execute({ taskId }: ListSubtasksQuery) {
    return this.tasks.children(taskId).map(taskLine);
  }
}
