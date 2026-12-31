import type { TaskEvent } from "../../domain/model/task-event.ts";
import type { ListLatestTaskEventsPort } from "../../ports/in/list-latest-task-events.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { ListLatestTaskEventsQuery } from "./list-latest-task-events.query.ts";

export class ListLatestTaskEventsUseCase implements ListLatestTaskEventsPort {
  constructor(private readonly tasks: Pick<TaskRepository, "events">) {}

  execute({ id, count }: ListLatestTaskEventsQuery): TaskEvent[] {
    return this.tasks.events(id, 0, 100_000).slice(-count);
  }
}
