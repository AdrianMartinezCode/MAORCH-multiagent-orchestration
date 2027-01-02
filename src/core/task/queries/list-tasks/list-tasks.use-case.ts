// A listing of tasks for a caller.
import { Task } from "../../domain/model/task.ts";
import { taskRelation } from "../../domain/model/task-relation.ts";
import type { ListTasksPort } from "../../ports/in/list-tasks.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { ListTasksQuery } from "./list-tasks.query.ts";

/** How many tasks a listing looks at. */
const LIST_LIMIT = 500;

/**
 * Tasks newest first: the caller's own and every task below them, or with
 * `all` every task. `open` (the default) leaves out final ones.
 */
export class ListTasksUseCase implements ListTasksPort {
  constructor(private readonly tasks: Pick<TaskRepository, "list" | "chain">) {}

  execute({ caller, all, open = true, limit = LIST_LIMIT }: ListTasksQuery) {
    const { tasks } = this;
    return tasks
      .list({ limit })
      .filter((t) => !open || !Task.isFinal(t.state))
      .filter(
        (t) => all || taskRelation(tasks.chain(t.id), caller) !== "other",
      );
  }
}
