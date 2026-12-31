import { EndThreadCommand } from "../../../message/commands/end-thread/end-thread.command.ts";
import { EndedThread } from "../../../message/domain/model/ended-thread.ts";
import type { EndThreadPort } from "../../../message/ports/in/end-thread.port.ts";
import { Task } from "../../domain/model/task.ts";
import type { CancelSubtasksPort } from "../../ports/in/cancel-subtasks.port.ts";
import type { MoveTaskPort } from "../../ports/in/move-task.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import { MoveTaskCommand } from "../move-task/move-task.command.ts";
import type { CancelSubtasksCommand } from "./cancel-subtasks.command.ts";

/**
 * Cancels every task below `taskId` that is not final, and their queued and
 * running messages (ADR 0090). Their callers are not told: each caller is a
 * task above, which ended too. Runs inside the caller's transaction; returns
 * the threads it cancelled, for the running turns to be aborted.
 */
export class CancelSubtasksUseCase implements CancelSubtasksPort {
  constructor(
    private readonly tasks: Pick<TaskRepository, "children">,
    private readonly moveTask: MoveTaskPort,
    private readonly endThread: EndThreadPort,
  ) {}

  execute({ taskId, reason }: CancelSubtasksCommand): EndedThread[] {
    const out: EndedThread[] = [];
    const why = reason ?? `canceled with task ${taskId}`;
    const seen = new Set([taskId]);
    const todo = [...this.tasks.children(taskId)];
    for (let task = todo.shift(); task; task = todo.shift()) {
      if (seen.has(task.id)) continue;
      seen.add(task.id);
      todo.push(...this.tasks.children(task.id));
      if (Task.isFinal(task.state)) continue;
      this.moveTask.execute(
        new MoveTaskCommand(task.id, "canceled", { error: why }),
      );
      const ended = this.endThread.execute(
        new EndThreadCommand(task.thread, why),
      );
      if (EndedThread.changed(ended)) out.push(ended);
    }
    return out;
  }
}
