import { TaskNotFoundError } from "../../domain/errors/task-not-found.error.ts";
import type {
  GetTaskPagePort,
  TaskPage,
} from "../../ports/in/get-task-page.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { GetTaskPageQuery } from "./get-task-page.query.ts";

export class GetTaskPageUseCase implements GetTaskPagePort {
  constructor(
    private readonly tasks: Pick<
      TaskRepository,
      "get" | "events" | "children" | "chain"
    >,
  ) {}

  execute({ id }: GetTaskPageQuery): TaskPage {
    const task = this.tasks.get(id);
    if (!task) throw new TaskNotFoundError(id, { ofCaller: false });
    return {
      task,
      events: this.tasks.events(id, 0, 10_000),
      subtasks: this.tasks.children(id),
      above: this.tasks.chain(id).slice(1),
    };
  }
}
