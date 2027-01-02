import type { TaskEvent } from "../../domain/model/task-event.ts";
import type { ListTaskEventsOfTypePort } from "../../ports/in/list-task-events-of-type.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { ListTaskEventsOfTypeQuery } from "./list-task-events-of-type.query.ts";

export class ListTaskEventsOfTypeUseCase implements ListTaskEventsOfTypePort {
  constructor(private readonly tasks: Pick<TaskRepository, "eventsOfType">) {}

  execute({ id, type }: ListTaskEventsOfTypeQuery): TaskEvent[] {
    return this.tasks.eventsOfType(id, type);
  }
}
