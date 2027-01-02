import type { Clock } from "../../../shared/clock.ts";
import { Task } from "../../domain/model/task.ts";
import type { MoveTaskPort } from "../../ports/in/move-task.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { MoveTaskCommand } from "./move-task.command.ts";

/** Runs inside the caller's transaction: the task and its event go together. */
export class MoveTaskUseCase implements MoveTaskPort {
  constructor(
    private readonly tasks: Pick<TaskRepository, "get" | "save" | "append">,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ taskId, state, outcome }: MoveTaskCommand): Task | null {
    const task = this.tasks.get(taskId);
    if (!task) return null;
    const at = new Date(this.clock.now()).toISOString();
    const moved = Task.move(task, state, outcome, at);
    if (!moved) return null;
    this.tasks.save(moved);
    const { result, error, question, quiet } = outcome;
    this.tasks.append(taskId, "task.state", {
      state,
      from: task.state,
      ...(result !== undefined && { result }),
      ...(error !== undefined && { error }),
      ...(question !== undefined && { question }),
      ...(quiet && { quiet }),
    });
    return moved;
  }
}
