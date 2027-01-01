import type { GetLatestCursorPort } from "../../ports/in/get-latest-cursor.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { GetLatestCursorQuery } from "./get-latest-cursor.query.ts";

export class GetLatestCursorUseCase implements GetLatestCursorPort {
  constructor(private readonly tasks: Pick<TaskRepository, "latestCursor">) {}

  execute(_query: GetLatestCursorQuery): number {
    return this.tasks.latestCursor();
  }
}
