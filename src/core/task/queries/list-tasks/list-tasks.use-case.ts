import { listedTasks } from "../../domain/model/task-list.ts";
import type { ListTasksPort } from "../../ports/in/list-tasks.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { ListTasksQuery } from "./list-tasks.query.ts";

/** The caller's tasks and every task below them, or every task. */
export class ListTasksUseCase implements ListTasksPort {
  constructor(private readonly tasks: Pick<TaskRepository, "list" | "chain">) {}

  execute(query: ListTasksQuery) {
    return listedTasks(this.tasks, query.caller, query);
  }
}
