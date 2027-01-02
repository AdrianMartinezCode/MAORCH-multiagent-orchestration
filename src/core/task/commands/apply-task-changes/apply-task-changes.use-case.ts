import { CancelThreadMessagesCommand } from "../../../message/commands/cancel-thread-messages/cancel-thread-messages.command.ts";
import { EndThreadCommand } from "../../../message/commands/end-thread/end-thread.command.ts";
import { SendMessageCommand } from "../../../message/commands/send-message/send-message.command.ts";
import { EndedThread } from "../../../message/domain/model/ended-thread.ts";
import {
  type Message,
  type NewMessage,
  SERVER_SENDER,
} from "../../../message/domain/model/message.ts";
import type { CancelThreadMessagesPort } from "../../../message/ports/in/cancel-thread-messages.port.ts";
import type { EndThreadPort } from "../../../message/ports/in/end-thread.port.ts";
import type { SendMessagePort } from "../../../message/ports/in/send-message.port.ts";
import type { Clock } from "../../../shared/clock.ts";
import { InvalidTaskError } from "../../domain/errors/invalid-task.error.ts";
import { TaskStateError } from "../../domain/errors/task-state.error.ts";
import { Task } from "../../domain/model/task.ts";
import { quietRefusal } from "../../domain/model/task-access.ts";
import type { TaskChangeResult } from "../../domain/model/task-change.ts";
import { openQuietQuestion } from "../../domain/model/task-event.ts";
import {
  callerBody,
  knowsOfCancel,
  taskBody,
} from "../../domain/model/task-notice.ts";
import type { ApplyTaskChangesPort } from "../../ports/in/apply-task-changes.port.ts";
import type { CancelSubtasksPort } from "../../ports/in/cancel-subtasks.port.ts";
import type { FailTaskPort } from "../../ports/in/fail-task.port.ts";
import type { MoveTaskPort } from "../../ports/in/move-task.port.ts";
import type { NotifyTaskCallerPort } from "../../ports/in/notify-task-caller.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import { CancelSubtasksCommand } from "../cancel-subtasks/cancel-subtasks.command.ts";
import { FailTaskCommand } from "../fail-task/fail-task.command.ts";
import { MoveTaskCommand } from "../move-task/move-task.command.ts";
import { NotifyTaskCallerCommand } from "../notify-task-caller/notify-task-caller.command.ts";
import type { ApplyTaskChangesCommand } from "./apply-task-changes.command.ts";

/**
 * Applies a committing turn's task ops. Runs inside the turn's transaction;
 * returns the messages it queued and the threads it cancelled.
 */
export class ApplyTaskChangesUseCase implements ApplyTaskChangesPort {
  constructor(
    private readonly tasks: Pick<
      TaskRepository,
      "get" | "add" | "append" | "save" | "eventsOfType"
    >,
    private readonly moveTask: MoveTaskPort,
    private readonly cancelThreadMessages: CancelThreadMessagesPort,
    private readonly sendMessage: SendMessagePort,
    private readonly endThread: EndThreadPort,
    private readonly cancelSubtasks: CancelSubtasksPort,
    private readonly notifyTaskCaller: NotifyTaskCallerPort,
    private readonly failTask: FailTaskPort,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ changes }: ApplyTaskChangesCommand): TaskChangeResult {
    const queued: Message[] = [];
    const cancelled: EndedThread[] = [];
    const push = (m: Message | null) => {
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
            ...(op.requestedBudgetUsd !== undefined && {
              requestedBudgetUsd: op.requestedBudgetUsd,
            }),
            ...(op.workspace && { workspace: op.workspace }),
            ...(op.team && { team: op.team }),
            ...(op.effort && { effort: op.effort }),
            ...(op.notifiesCaller === false && { notifiesCaller: false }),
            ...(op.tainted && { tainted: true }),
          },
          new Date(this.clock.now()).toISOString(),
        );
        this.tasks.add(task);
        this.tasks.append(task.id, "task.state", { state: task.state });
        const opening = op.opening?.();
        const message = this.send({
          thread: task.thread,
          from: op.requestedBy,
          to: op.agent,
          kind: "task",
          ...(op.cause && { cause: op.cause }),
          ...(op.team && { team: op.team }),
          body: taskBody(opening ? { ...task, input: opening.body } : task),
          hops: 0,
        });
        if (message) opening?.sent(message.id);
        push(message);
      } else if (op.op === "taint") {
        const task = this.tasks.get(op.taskId);
        if (task) this.tasks.save({ ...task, tainted: true });
      } else if (op.op === "update") {
        const quiet = op.state === "input-required" && op.quiet;
        if (quiet) this.checkWorking(op.taskId);
        else {
          // The quiet question was asked after the tool call was let through:
          // the agent is told, for this change would be dropped in silence.
          const refused = quietRefusal(
            op.taskId,
            op.state,
            this.states(op.taskId),
          );
          if (refused) {
            push(this.tellDropped(op.taskId, op.state, refused.message));
            continue;
          }
        }
        const task = this.move(
          op.taskId,
          op.state,
          op.state === "completed"
            ? { result: op.message }
            : op.state === "failed"
              ? { error: op.message }
              : { question: op.message, ...(quiet && { quiet }) },
        );
        if (task?.state === "failed") failed.push(task);
        else if (task) {
          // A message queued for this task's agent will not run: the task is
          // over (ADR 0146). Only those: what the turn sent to others, and the
          // thread's questions and approvals, stay. Done before the notice.
          let body: string | undefined;
          if (task.state === "completed") {
            const ids = this.cancelThreadMessages.execute(
              new CancelThreadMessagesCommand(
                task.thread,
                "task completed",
                task.agent,
              ),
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
        // A quiet question's reply is only stored: no message wakes the agent.
        const asked = openQuietQuestion(this.states(op.taskId));
        const current = this.tasks.get(op.taskId);
        const task =
          current?.state === "working"
            ? current
            : this.move(op.taskId, "working");
        if (!task) continue;
        this.tasks.append(task.id, "message", {
          from: op.from,
          body: op.message,
          ...(op.via && { via: op.via }),
          ...(asked !== undefined && { answers: asked }),
        });
        if (asked === undefined) {
          push(
            this.send({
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
          const own = this.endThread.execute(
            new EndThreadCommand(task.thread, why),
          );
          if (EndedThread.changed(own)) cancelled.push(own);
          cancelled.push(
            ...this.cancelSubtasks.execute(
              new CancelSubtasksCommand(task.id, op.reason),
            ),
          );
          if (!knowsOfCancel(task, op.by, op.thread)) notify(task);
        }
      }
    }
    // After every op, so a subtask created later in the same turn ends too. The
    // notice goes last, so ending the thread cannot cancel it.
    for (const task of failed) {
      const { notice, ended } = this.failTask.execute(
        new FailTaskCommand(task, task.error ?? "failed", false, true),
      );
      cancelled.push(...ended);
      push(notice);
    }
    return { queued, cancelled };
  }

  private states(taskId: string) {
    return this.tasks.eventsOfType(taskId, "task.state");
  }

  /** A quiet question is asked only of a working task, or the asker must know. */
  private checkWorking(taskId: string): void {
    const task = this.tasks.get(taskId);
    if (!task) throw new InvalidTaskError(`no task ${taskId}`);
    if (task.state !== "working") {
      throw new TaskStateError(taskId, task.state);
    }
  }

  private tellDropped(
    taskId: string,
    state: "input-required" | "completed" | "failed",
    why: string,
  ): Message | null {
    const task = this.tasks.get(taskId);
    if (!task) return null;
    const what =
      state === "completed"
        ? `Task ${taskId} was not completed`
        : "Your question was not asked";
    return this.send({
      thread: task.thread,
      from: SERVER_SENDER,
      to: task.agent,
      kind: "tell",
      body: `${what}: ${why}.`,
      hops: 0,
    });
  }

  private send(message: NewMessage): Message {
    return this.sendMessage.execute(new SendMessageCommand(message));
  }

  private move(...args: ConstructorParameters<typeof MoveTaskCommand>) {
    return this.moveTask.execute(new MoveTaskCommand(...args));
  }
}
