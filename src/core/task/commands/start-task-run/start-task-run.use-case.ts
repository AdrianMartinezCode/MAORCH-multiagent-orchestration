import type { StartTaskRunPort } from "../../ports/in/start-task-run.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { StartTaskRunCommand } from "./start-task-run.command.ts";

/**
 * When a turn in a task's thread starts: the task is working, the run is
 * recorded. A task waiting for its caller's answer stays `input-required`:
 * only that answer (the `reply` op) resumes it, not a subtask's late notice,
 * so the turn that reads the notice cannot complete the task.
 */
export class StartTaskRunUseCase implements StartTaskRunPort {
  constructor(private readonly tasks: TaskRepository) {}

  execute({ message }: StartTaskRunCommand): void {
    const task = this.tasks.ofThread(message.thread);
    if (!task) return;
    if (message.to === task.agent && task.state !== "input-required") {
      this.tasks.move(task.id, "working");
    }
    this.tasks.append(task.id, "run.started", {
      messageId: message.id,
      agent: message.to,
    });
  }
}
