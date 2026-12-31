import type { ListPendingApprovalsPort } from "../../../approval/ports/in/list-pending-approvals.port.ts";
import { ListPendingApprovalsQuery } from "../../../approval/queries/list-pending-approvals/list-pending-approvals.query.ts";
import type { EndedThread } from "../../../message/domain/model/ended-thread.ts";
import type { Message } from "../../../message/domain/model/message.ts";
import type { CheckThreadBusyPort } from "../../../message/ports/in/check-thread-busy.port.ts";
import { CheckThreadBusyQuery } from "../../../message/queries/check-thread-busy/check-thread-busy.query.ts";
import type { ListPendingQuestionsPort } from "../../../question/ports/in/list-pending-questions.port.ts";
import { ListPendingQuestionsQuery } from "../../../question/queries/list-pending-questions/list-pending-questions.query.ts";
import { Task } from "../../domain/model/task.ts";
import type { ChargeTaskPort } from "../../ports/in/charge-task.port.ts";
import type { FailTaskPort } from "../../ports/in/fail-task.port.ts";
import type { MoveTaskPort } from "../../ports/in/move-task.port.ts";
import type { NotifyTaskCallerPort } from "../../ports/in/notify-task-caller.port.ts";
import type { SettleTaskRunPort } from "../../ports/in/settle-task-run.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { TaskHoldReader } from "../../ports/out/task-hold.reader.ts";
import { ChargeTaskCommand } from "../charge-task/charge-task.command.ts";
import { FailTaskCommand } from "../fail-task/fail-task.command.ts";
import { MoveTaskCommand } from "../move-task/move-task.command.ts";
import { NotifyTaskCallerCommand } from "../notify-task-caller/notify-task-caller.command.ts";
import type { SettleTaskRunCommand } from "./settle-task-run.command.ts";

/**
 * After a turn in a task's thread committed (inside its transaction, after
 * `complete`): records `run.done`, and when the thread has nothing left to do,
 * completes the task with the output of its own agent's turn (or fails it if
 * another agent's turn ended the thread). Returns the caller's notice, if any,
 * and what the failure dismissed, to announce after the commit.
 */
export class SettleTaskRunUseCase implements SettleTaskRunPort {
  constructor(
    private readonly tasks: Pick<
      TaskRepository,
      "ofThread" | "append" | "get" | "children"
    >,
    private readonly moveTask: MoveTaskPort,
    private readonly checkThreadBusy: CheckThreadBusyPort,
    private readonly listPendingApprovals: ListPendingApprovalsPort,
    private readonly listPendingQuestions: ListPendingQuestionsPort,
    private readonly holds: TaskHoldReader,
    private readonly chargeTask: ChargeTaskPort,
    private readonly failTask: FailTaskPort,
    private readonly notifyTaskCaller: NotifyTaskCallerPort,
  ) {}

  execute({ trigger, agent, output, costUsd }: SettleTaskRunCommand): {
    notice: Message | null;
    ended: EndedThread[];
  } {
    const nothing = { notice: null, ended: [] };
    const task = this.tasks.ofThread(trigger.thread);
    if (!task) return nothing;
    this.chargeTask.execute(new ChargeTaskCommand(task.thread, costUsd));
    this.tasks.append(task.id, "run.done", {
      messageId: trigger.id,
      agent,
      status: "done",
    });
    const current = this.tasks.get(task.id) as Task;
    if (current.state !== "working") return nothing;
    if (
      this.checkThreadBusy.execute(new CheckThreadBusyQuery(task.thread)) ||
      this.waitsOnHuman(task.thread) ||
      this.waitsOnSubtask(current) ||
      this.holds.isHeld(current)
    )
      return nothing;
    if (agent !== task.agent) {
      const quiet = `the thread went quiet after ${agent}'s turn, without an answer from ${task.agent}`;
      return this.failTask.execute(new FailTaskCommand(task, quiet, true));
    }
    const done = this.moveTask.execute(
      new MoveTaskCommand(task.id, "completed", {
        result: output.trim() || "(no answer)",
      }),
    );
    if (!done) return nothing;
    const notice = this.notifyTaskCaller.execute(
      new NotifyTaskCallerCommand(done),
    );
    return { notice, ended: [] };
  }

  /** Whether something in the thread waits on the human: a question or an approval. */
  private waitsOnHuman(thread: string): boolean {
    return (
      this.listPendingQuestions
        .execute(new ListPendingQuestionsQuery())
        .some((q) => q.thread === thread) ||
      this.listPendingApprovals
        .execute(new ListPendingApprovalsQuery())
        .some((a) => a.thread === thread)
    );
  }

  /**
   * Whether the task waits on a task it created that is not final: its notice
   * will come back into the thread (ADR 0076).
   */
  private waitsOnSubtask(task: Task): boolean {
    return this.tasks.children(task.id).some((c) => !Task.isFinal(c.state));
  }
}
