import type { Clock } from "../../../../ports/clock.ts";
import type { MessageQueue } from "../../../../ports/store/queue.ts";
import { changed, endThread } from "../../../app/dismiss.ts";
import type { ApprovalRepository } from "../../../approval/ports/out/approval.repository.ts";
import type { Envelope } from "../../../domain/types.ts";
import type { QuestionRepository } from "../../../question/ports/out/question.repository.ts";
import { Task } from "../../domain/model/task.ts";
import type {
  CancelledThread,
  TaskChangeResult,
} from "../../domain/model/task-change.ts";
import { callerBody, taskBody } from "../../domain/model/task-notice.ts";
import type { ApplyTaskChangesPort } from "../../ports/in/apply-task-changes.port.ts";
import type { CancelSubtasksPort } from "../../ports/in/cancel-subtasks.port.ts";
import type { MoveTaskPort } from "../../ports/in/move-task.port.ts";
import type { NotifyTaskCallerPort } from "../../ports/in/notify-task-caller.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import { CancelSubtasksCommand } from "../cancel-subtasks/cancel-subtasks.command.ts";
import { MoveTaskCommand } from "../move-task/move-task.command.ts";
import { NotifyTaskCallerCommand } from "../notify-task-caller/notify-task-caller.command.ts";
import type { ApplyTaskChangesCommand } from "./apply-task-changes.command.ts";

/**
 * Applies a committing turn's task ops. Runs inside the turn's transaction;
 * returns the messages it queued and the threads it cancelled.
 */
export class ApplyTaskChangesUseCase implements ApplyTaskChangesPort {
  constructor(
    private readonly tasks: Pick<TaskRepository, "get" | "add" | "append">,
    private readonly moveTask: MoveTaskPort,
    private readonly queue: Pick<MessageQueue, "enqueue" | "cancelThread">,
    private readonly approvals: ApprovalRepository,
    private readonly questions: QuestionRepository,
    private readonly cancelSubtasks: CancelSubtasksPort,
    private readonly notifyTaskCaller: NotifyTaskCallerPort,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ changes }: ApplyTaskChangesCommand): TaskChangeResult {
    const ends = {
      cancelThread: (thread: string, why: string) =>
        this.queue.cancelThread(thread, why),
      approvals: this.approvals,
      questions: this.questions,
    };
    const queued: Envelope[] = [];
    const cancelled: CancelledThread[] = [];
    const push = (m: Envelope | null) => {
      if (m) queued.push(m);
    };
    const notify = (task: Task, question?: string, body?: string) =>
      push(
        this.notifyTaskCaller.execute(
          new NotifyTaskCallerCommand(task, question, body),
        ),
      );
    const failed: Task[] = [];
    for (const op of changes) {
      if (op.op === "create") {
        const task = Task.create(
          {
            id: op.id,
            agent: op.agent,
            requestedBy: op.requestedBy,
            input: op.input,
            ...(op.replyThread && { replyThread: op.replyThread }),
            ...(op.cause && { cause: op.cause }),
            ...(op.parentTaskId && { parentTaskId: op.parentTaskId }),
            ...(op.budgetUsd !== undefined && { budgetUsd: op.budgetUsd }),
            ...(op.workspace && { workspace: op.workspace }),
            ...(op.team && { team: op.team }),
          },
          new Date(this.clock.now()).toISOString(),
        );
        this.tasks.add(task);
        this.tasks.append(task.id, "task.state", { state: task.state });
        push(
          this.queue.enqueue({
            thread: task.thread,
            from: op.requestedBy,
            to: op.agent,
            kind: "task",
            ...(op.cause && { cause: op.cause }),
            ...(op.team && { team: op.team }),
            body: taskBody(task),
            hops: 0,
          }),
        );
      } else if (op.op === "update") {
        const task = this.move(
          op.taskId,
          op.state,
          op.state === "completed"
            ? { result: op.message }
            : op.state === "failed"
              ? { error: op.message }
              : { question: op.message },
        );
        if (task?.state === "failed") failed.push(task);
        else if (task) {
          // A message queued for this task's agent will not run: the task is
          // over (ADR 0146). Only those: what the turn sent to others, and the
          // thread's questions and approvals, stay. Done before the notice.
          let body: string | undefined;
          if (task.state === "completed") {
            const ids = this.queue.cancelThread(
              task.thread,
              "task completed",
              task.agent,
            );
            const dropped = ids.length;
            if (dropped > 0) {
              cancelled.push({
                thread: task.thread,
                ids,
                approvals: [],
                questions: [],
              });
              body = `${callerBody(task)}\n\n(${dropped} queued ${dropped === 1 ? "message was" : "messages were"} not delivered: the task had completed.)`;
            }
          }
          notify(
            task,
            op.state === "input-required" ? op.message : undefined,
            body,
          );
        }
      } else if (op.op === "reply") {
        // A task already working only takes the message, for its next turn (ADR 0146).
        const current = this.tasks.get(op.taskId);
        const task =
          current?.state === "working"
            ? current
            : this.move(op.taskId, "working");
        if (task) {
          this.tasks.append(task.id, "message", {
            from: op.from,
            body: op.message,
            ...(op.via && { via: op.via }),
          });
          push(
            this.queue.enqueue({
              thread: task.thread,
              from: op.from,
              to: task.agent,
              kind: "reply",
              ...(op.cause && { cause: op.cause }),
              body: op.message,
              hops: 0,
            }),
          );
        }
      } else {
        const why = op.reason ?? `canceled by ${op.by}`;
        const task = this.move(op.taskId, "canceled", { error: why });
        if (task) {
          const own = endThread(ends, task.thread, why);
          if (changed(own)) cancelled.push(own);
          cancelled.push(
            ...this.cancelSubtasks.execute(
              new CancelSubtasksCommand(task.id, op.reason),
            ),
          );
          // Its requester may wait on it (ADR 0090). Only one that cancels it
          // from the thread the result would reach already knows.
          const knows =
            op.by === task.requestedBy && op.thread === task.replyThread;
          if (!knows) notify(task);
        }
      }
    }
    // After every op, so a subtask created later in the same turn ends too. The
    // notice goes last, so ending the thread cannot cancel it.
    for (const task of failed) {
      const own = endThread(ends, task.thread, task.error ?? "failed");
      if (changed(own)) cancelled.push(own);
      cancelled.push(
        ...this.cancelSubtasks.execute(new CancelSubtasksCommand(task.id)),
      );
      notify(task);
    }
    return { queued, cancelled };
  }

  private move(...args: ConstructorParameters<typeof MoveTaskCommand>) {
    return this.moveTask.execute(new MoveTaskCommand(...args));
  }
}
