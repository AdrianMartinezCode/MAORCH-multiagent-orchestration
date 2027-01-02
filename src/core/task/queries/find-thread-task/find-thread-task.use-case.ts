import type { Task } from "../../domain/model/task.ts";
import type { FindThreadTaskPort } from "../../ports/in/find-thread-task.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { FindThreadTaskQuery } from "./find-thread-task.query.ts";

export class FindThreadTaskUseCase implements FindThreadTaskPort {
  constructor(private readonly tasks: Pick<TaskRepository, "ofThread">) {}

  execute({ thread }: FindThreadTaskQuery): Task | null {
    return this.tasks.ofThread(thread);
  }
}
