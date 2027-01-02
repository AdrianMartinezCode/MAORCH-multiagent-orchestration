import { DismissThreadWaitsCommand } from "../../../message/commands/dismiss-thread-waits/dismiss-thread-waits.command.ts";
import { EndThreadCommand } from "../../../message/commands/end-thread/end-thread.command.ts";
import { EndedThread } from "../../../message/domain/model/ended-thread.ts";
import type { Message } from "../../../message/domain/model/message.ts";
import type { DismissThreadWaitsPort } from "../../../message/ports/in/dismiss-thread-waits.port.ts";
import type { EndThreadPort } from "../../../message/ports/in/end-thread.port.ts";
import type { CancelSubtasksPort } from "../../ports/in/cancel-subtasks.port.ts";
import type { FailTaskPort } from "../../ports/in/fail-task.port.ts";
import type { MoveTaskPort } from "../../ports/in/move-task.port.ts";
import type { NotifyTaskCallerPort } from "../../ports/in/notify-task-caller.port.ts";
import { CancelSubtasksCommand } from "../cancel-subtasks/cancel-subtasks.command.ts";
import { MoveTaskCommand } from "../move-task/move-task.command.ts";
import { NotifyTaskCallerCommand } from "../notify-task-caller/notify-task-caller.command.ts";
import type { FailTaskCommand } from "./fail-task.command.ts";

/**
 * Fails a task and ends it as applying changes ends a failed task: the thread,
 * the subtasks, then the caller's notice last. With `keepMessages`, for a task
 * with nothing left to run, the thread's waits and grants are dismissed and its
 * messages left. Runs inside the caller's transaction; the notice and the
 * cancelled threads are announced after it commits. Nothing happens when the
 * task cannot fail (it ended meanwhile).
 */
export class FailTaskUseCase implements FailTaskPort {
  constructor(
    private readonly moveTask: MoveTaskPort,
    private readonly endThread: EndThreadPort,
    private readonly dismissThreadWaits: DismissThreadWaitsPort,
    private readonly cancelSubtasks: CancelSubtasksPort,
    private readonly notifyTaskCaller: NotifyTaskCallerPort,
  ) {}

  execute({ task, error, keepMessages, alreadyFailed }: FailTaskCommand): {
    notice: Message | null;
    ended: EndedThread[];
  } {
    const failed = alreadyFailed
      ? task
      : this.moveTask.execute(
          new MoveTaskCommand(task.id, "failed", { error }),
        );
    if (!failed) return { notice: null, ended: [] };
    const why = failed.error ?? error;
    const own = keepMessages
      ? this.dismissWaits(task.thread, why)
      : this.endThread.execute(new EndThreadCommand(task.thread, why));
    const ended: EndedThread[] = EndedThread.changed(own) ? [own] : [];
    ended.push(
      ...this.cancelSubtasks.execute(new CancelSubtasksCommand(task.id)),
    );
    const notice = this.notifyTaskCaller.execute(
      new NotifyTaskCallerCommand(failed),
    );
    return { notice, ended };
  }

  private dismissWaits(thread: string, why: string): EndedThread {
    const waits = this.dismissThreadWaits.execute(
      new DismissThreadWaitsCommand(thread, why),
    );
    return { thread, ids: [], ...waits };
  }
}
