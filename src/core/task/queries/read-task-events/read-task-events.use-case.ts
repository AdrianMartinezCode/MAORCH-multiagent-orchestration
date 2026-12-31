import { TaskNotFoundError } from "../../domain/errors/task-not-found.error.ts";
import { Task } from "../../domain/model/task.ts";
import type {
  ReadTaskEventsPort,
  TaskEvents,
} from "../../ports/in/read-task-events.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { ReadTaskEventsQuery } from "./read-task-events.query.ts";

export class ReadTaskEventsUseCase implements ReadTaskEventsPort {
  constructor(private readonly tasks: Pick<TaskRepository, "get" | "events">) {}

  execute({ id, afterSeq }: ReadTaskEventsQuery): TaskEvents {
    const events = this.tasks.events(id, afterSeq);
    const task = this.tasks.get(id);
    if (!task) throw new TaskNotFoundError(id, { ofCaller: false });
    return { events, ended: Task.isFinal(task.state) };
  }
}
