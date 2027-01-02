import type { Task } from "../../domain/model/task.ts";
import type { ListOpenedTasksPort } from "../../ports/in/list-opened-tasks.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { ListOpenedTasksQuery } from "./list-opened-tasks.query.ts";

export class ListOpenedTasksUseCase implements ListOpenedTasksPort {
  constructor(private readonly tasks: Pick<TaskRepository, "openedFrom">) {}

  execute({ thread }: ListOpenedTasksQuery): Task[] {
    return this.tasks.openedFrom(thread);
  }
}
