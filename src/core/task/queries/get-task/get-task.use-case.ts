import { TaskNotFoundError } from "../../domain/errors/task-not-found.error.ts";
import type { Task } from "../../domain/model/task.ts";
import type { TaskEvent } from "../../domain/model/task-event.ts";
import { taskRelation } from "../../domain/model/task-relation.ts";
import type { GetTaskPort } from "../../ports/in/get-task.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { GetTaskQuery } from "./get-task.query.ts";

/** The task with its last `recent` events, if the caller may read it. */
export class GetTaskUseCase implements GetTaskPort {
  constructor(
    private readonly tasks: Pick<TaskRepository, "chain" | "events">,
  ) {}

  execute({ caller, id, recent }: GetTaskQuery): {
    task: Task;
    events: TaskEvent[];
  } {
    // Its creator, or the creator of a task above it.
    const chain = this.tasks.chain(id);
    if (!chain[0] || taskRelation(chain, caller) === "other") {
      throw new TaskNotFoundError(id);
    }
    const events =
      recent === 0 ? [] : this.tasks.events(id, 0, 100_000).slice(-recent);
    return { task: chain[0], events };
  }
}
