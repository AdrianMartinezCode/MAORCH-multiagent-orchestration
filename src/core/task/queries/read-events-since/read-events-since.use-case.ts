import type { ReadEventsSincePort } from "../../ports/in/read-events-since.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { ReadEventsSinceQuery } from "./read-events-since.query.ts";

export class ReadEventsSinceUseCase implements ReadEventsSincePort {
  constructor(private readonly tasks: Pick<TaskRepository, "eventsSince">) {}

  execute({ cursor, limit }: ReadEventsSinceQuery) {
    return this.tasks.eventsSince(cursor, limit);
  }
}
