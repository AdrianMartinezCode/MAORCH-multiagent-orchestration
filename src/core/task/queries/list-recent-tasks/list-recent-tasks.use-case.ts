import type { Task } from "../../domain/model/task.ts";
import type { ListRecentTasksPort } from "../../ports/in/list-recent-tasks.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { ListRecentTasksQuery } from "./list-recent-tasks.query.ts";

/** An unfinished task may wait for the human: the limit never cuts one off. */
export class ListRecentTasksUseCase implements ListRecentTasksPort {
  constructor(private readonly tasks: Pick<TaskRepository, "list">) {}

  execute({ limit }: ListRecentTasksQuery): Task[] {
    return this.tasks.list({ limit, allUnfinished: true });
  }
}
