import { AnnounceEndedThreadsCommand } from "../../../message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import { FailMessageCommand } from "../../../message/commands/fail-message/fail-message.command.ts";
import type { EndedThread } from "../../../message/domain/model/ended-thread.ts";
import type { AnnounceEndedThreadsPort } from "../../../message/ports/in/announce-ended-threads.port.ts";
import type { CheckThreadBusyPort } from "../../../message/ports/in/check-thread-busy.port.ts";
import type { FailMessagePort } from "../../../message/ports/in/fail-message.port.ts";
import type { FindMessagePort } from "../../../message/ports/in/find-message.port.ts";
import { CheckThreadBusyQuery } from "../../../message/queries/check-thread-busy/check-thread-busy.query.ts";
import { FindMessageQuery } from "../../../message/queries/find-message/find-message.query.ts";
import type { EventPublisher } from "../../../shared/event.publisher.ts";
import type { UnitOfWork } from "../../../shared/unit-of-work.ts";
import { openQuietQuestion } from "../../domain/model/task-event.ts";
import { resumedBody, timedOutTwice } from "../../domain/model/task-notice.ts";
import { stoppedRun } from "../../domain/model/task-run.ts";
import type { FailTaskPort } from "../../ports/in/fail-task.port.ts";
import type { FailTaskRunPort } from "../../ports/in/fail-task-run.port.ts";
import type { NotifyTaskCallerPort } from "../../ports/in/notify-task-caller.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { TaskBranchReader } from "../../ports/out/task-branch.reader.ts";
import { FailTaskCommand } from "../fail-task/fail-task.command.ts";
import { NotifyTaskCallerCommand } from "../notify-task-caller/notify-task-caller.command.ts";
import type { FailTaskRunCommand } from "./fail-task-run.command.ts";

/**
 * When a turn in a task's thread did not commit: does what `stoppedRun` says of
 * its message and task. When the thread has nothing left, the task fails.
 */
export class FailTaskRunUseCase implements FailTaskRunPort {
  constructor(
    private readonly tasks: Pick<
      TaskRepository,
      "ofThread" | "eventsOfType" | "append" | "get"
    >,
    private readonly findMessage: FindMessagePort,
    private readonly failMessage: FailMessagePort,
    /** Deliveries a message gets before it is failed. */
    private readonly maxAttempts: number,
    private readonly checkThreadBusy: CheckThreadBusyPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly events: EventPublisher,
    private readonly failTask: FailTaskPort,
    private readonly notifyTaskCaller: NotifyTaskCallerPort,
    private readonly announceEndedThreads: AnnounceEndedThreadsPort,
    private readonly taskBranches: TaskBranchReader,
  ) {}

  execute({
    message,
    status,
    error,
    timedOut = false,
  }: FailTaskRunCommand): void {
    const task = this.tasks.ofThread(message.thread);
    if (!task) return;
    const ended: EndedThread[] = [];
    // Read before the transaction, so git never holds it open.
    const work = timedOut ? this.taskBranches.unmerged(task) : null;
    const notice = this.unitOfWork.run(() => {
      const run = stoppedRun({
        status,
        timedOut,
        earlierTimeouts: this.tasks.eventsOfType(task.id, "run.timeout").length,
        stored: this.findMessage.execute(new FindMessageQuery(message.id)),
        maxAttempts: this.maxAttempts,
      });
      // Written resumed or not: a failed task with one keeps its worktree.
      if (run.timeouts > 0) {
        this.tasks.append(task.id, "run.timeout", {
          messageId: message.id,
          agent: message.to,
          error,
          count: run.timeouts,
          resumed: run.resumed,
        });
      }
      if (run.failMessage) {
        this.failMessage.execute(new FailMessageCommand(message.id, error));
      }
      this.tasks.append(task.id, "run.done", {
        messageId: message.id,
        agent: message.to,
        status,
        error,
      });
      // A quiet question outlives the turns around it: only its answer, its
      // taking back or the task's end closes it.
      const asking =
        openQuietQuestion(this.tasks.eventsOfType(task.id, "task.state")) !==
        undefined;
      if (run.failTask && !asking) {
        const out = this.failTask.execute(
          new FailTaskCommand(task, timedOutTwice(error, work)),
        );
        ended.push(...out.ended);
        return out.notice;
      }
      if (
        asking ||
        status === "cancelled" ||
        this.checkThreadBusy.execute(new CheckThreadBusyQuery(task.thread))
      ) {
        return run.resumed && this.tasks.get(task.id)?.state === "working"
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
    this.announceEndedThreads.execute(new AnnounceEndedThreadsCommand(ended));
    if (notice)
      this.events.publish({ type: "message_queued", message: notice });
  }
}
