import type { EventPublisher } from "../../../../ports/events.ts";
import type { MessageQueue } from "../../../../ports/store/queue.ts";
import type { ThreadQueries } from "../../../../ports/store/thread.ts";
import { emitCancelled } from "../../../app/dismiss.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import type { CancelledThread } from "../../domain/model/task-change.ts";
import { resumedBody, timedOutTwice } from "../../domain/model/task-notice.ts";
import type { FailTaskPort } from "../../ports/in/fail-task.port.ts";
import type { FailTaskRunPort } from "../../ports/in/fail-task-run.port.ts";
import type { NotifyTaskCallerPort } from "../../ports/in/notify-task-caller.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import { FailTaskCommand } from "../fail-task/fail-task.command.ts";
import { NotifyTaskCallerCommand } from "../notify-task-caller/notify-task-caller.command.ts";
import type { FailTaskRunCommand } from "./fail-task-run.command.ts";

/**
 * When a turn in a task's thread did not commit. A released message that used
 * its last attempt is failed now rather than on the next claim, so the task
 * fails with its real error. When the thread has nothing left, the task fails.
 * A turn the runner's timer stopped (`timedOut`) is resumed once; the second
 * one fails the task even with attempts left (ADR 0116).
 */
export class FailTaskRunUseCase implements FailTaskRunPort {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly queue: Pick<MessageQueue, "maxAttempts" | "get" | "fail">,
    private readonly threads: Pick<ThreadQueries, "threadMessages">,
    private readonly unitOfWork: UnitOfWork,
    private readonly events: EventPublisher,
    private readonly failTask: FailTaskPort,
    private readonly notifyTaskCaller: NotifyTaskCallerPort,
  ) {}

  execute({
    message,
    status,
    error,
    timedOut = false,
  }: FailTaskRunCommand): void {
    const task = this.tasks.ofThread(message.thread);
    if (!task) return;
    const ended: CancelledThread[] = [];
    const notice = this.unitOfWork.run(() => {
      const stored = this.queue.get(message.id);
      const timeout = timedOut && status === "released";
      const count = timeout
        ? this.tasks.eventsOfType(task.id, "run.timeout").length + 1
        : 0;
      // Resumed only when the message stays queued for another attempt. The
      // event is written either way: a failed task with one keeps its worktree.
      const resumed =
        count === 1 &&
        stored?.status === "queued" &&
        stored.attempts < this.queue.maxAttempts;
      if (timeout) {
        this.tasks.append(task.id, "run.timeout", {
          messageId: message.id,
          agent: message.to,
          error,
          count,
          resumed,
        });
      }
      if (
        status === "released" &&
        stored?.status === "queued" &&
        (count >= 2 || stored.attempts >= this.queue.maxAttempts)
      ) {
        this.queue.fail(message.id, error);
      }
      this.tasks.append(task.id, "run.done", {
        messageId: message.id,
        agent: message.to,
        status,
        error,
      });
      if (count >= 2) {
        const out = this.failTask.execute(
          new FailTaskCommand(task, timedOutTwice(error)),
        );
        ended.push(...out.ended);
        return out.notice;
      }
      if (status === "cancelled" || this.busy(task.thread)) {
        return resumed && this.tasks.get(task.id)?.state === "working"
          ? this.notifyTaskCaller.execute(
              new NotifyTaskCallerCommand(
                task,
                undefined,
                resumedBody(task, error),
              ),
            )
          : null;
      }
      const out = this.failTask.execute(new FailTaskCommand(task, error, true));
      ended.push(...out.ended);
      return out.notice;
    });
    emitCancelled({ events: this.events }, ended);
    if (notice) this.events.emit({ type: "message_queued", message: notice });
  }

  /** Whether the thread still has work queued or running. */
  private busy(thread: string): boolean {
    return this.threads
      .threadMessages(thread)
      .some((m) => m.status === "queued" || m.status === "claimed");
  }
}
