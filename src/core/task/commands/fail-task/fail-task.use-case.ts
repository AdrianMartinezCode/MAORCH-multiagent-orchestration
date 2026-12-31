import type { MessageQueue } from "../../../../ports/store/queue.ts";
import { changed, dismissThread, endThread } from "../../../app/dismiss.ts";
import type { ApprovalRepository } from "../../../approval/ports/out/approval.repository.ts";
import type { Envelope } from "../../../domain/types.ts";
import type { QuestionRepository } from "../../../question/ports/out/question.repository.ts";
import type { CancelledThread } from "../../domain/model/task-change.ts";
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
    private readonly queue: Pick<MessageQueue, "cancelThread">,
    private readonly approvals: ApprovalRepository,
    private readonly questions: QuestionRepository,
    private readonly cancelSubtasks: CancelSubtasksPort,
    private readonly notifyTaskCaller: NotifyTaskCallerPort,
  ) {}

  execute({ task, error, keepMessages }: FailTaskCommand): {
    notice: Envelope | null;
    ended: CancelledThread[];
  } {
    const failed = this.moveTask.execute(
      new MoveTaskCommand(task.id, "failed", { error }),
    );
    if (!failed) return { notice: null, ended: [] };
    const why = failed.error ?? error;
    const own = keepMessages
      ? this.dismissWaits(task.thread, why)
      : endThread(
          {
            cancelThread: (thread: string, reason: string) =>
              this.queue.cancelThread(thread, reason),
            approvals: this.approvals,
            questions: this.questions,
          },
          task.thread,
          why,
        );
    const ended: CancelledThread[] = changed(own) ? [own] : [];
    ended.push(
      ...this.cancelSubtasks.execute(new CancelSubtasksCommand(task.id)),
    );
    const notice = this.notifyTaskCaller.execute(
      new NotifyTaskCallerCommand(failed),
    );
    return { notice, ended };
  }

  private dismissWaits(thread: string, why: string): CancelledThread {
    const waits = dismissThread(
      { approvals: this.approvals, questions: this.questions },
      thread,
      why,
    );
    return { thread, ids: [], ...waits };
  }
}
