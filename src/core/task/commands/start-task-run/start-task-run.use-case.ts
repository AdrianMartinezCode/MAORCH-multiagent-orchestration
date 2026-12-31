import type { StartTaskRunPort } from "../../ports/in/start-task-run.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { StartTaskRunCommand } from "./start-task-run.command.ts";

export class StartTaskRunUseCase implements StartTaskRunPort {
  constructor(readonly tasks: TaskRepository) {}

  execute(_: StartTaskRunCommand): void {
    throw new Error("not implemented");
  }
}
