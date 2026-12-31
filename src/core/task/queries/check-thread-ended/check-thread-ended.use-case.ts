import { Task } from "../../domain/model/task.ts";
import type { CheckThreadEndedPort } from "../../ports/in/check-thread-ended.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { CheckThreadEndedQuery } from "./check-thread-ended.query.ts";

export class CheckThreadEndedUseCase implements CheckThreadEndedPort {
  constructor(private readonly tasks: Pick<TaskRepository, "ofThread">) {}

  execute({ thread }: CheckThreadEndedQuery): string | null {
    const task = this.tasks.ofThread(thread);
    return task && Task.endedBadly(task.state)
      ? `task ${task.id} is ${task.state}`
      : null;
  }
}
