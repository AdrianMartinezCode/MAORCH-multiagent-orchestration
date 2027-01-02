import type { EndedThread } from "../../../message/domain/model/ended-thread.ts";
import type { Message } from "../../../message/domain/model/message.ts";
import type { Task } from "../../domain/model/task.ts";
import type { ChargeTaskPort } from "../../ports/in/charge-task.port.ts";
import type { CheckThreadQuietPort } from "../../ports/in/check-thread-quiet.port.ts";
import type { FailTaskPort } from "../../ports/in/fail-task.port.ts";
import type { MoveTaskPort } from "../../ports/in/move-task.port.ts";
import type { NotifyTaskCallerPort } from "../../ports/in/notify-task-caller.port.ts";
import type { SettleTaskRunPort } from "../../ports/in/settle-task-run.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { TaskHoldReader } from "../../ports/out/task-hold.reader.ts";
import { CheckThreadQuietQuery } from "../../queries/check-thread-quiet/check-thread-quiet.query.ts";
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
    private readonly tasks: Pick<TaskRepository, "ofThread" | "append" | "get">,
    private readonly moveTask: MoveTaskPort,
    private readonly checkThreadQuiet: CheckThreadQuietPort,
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
    const { quiet, openSubtasks } = this.checkThreadQuiet.execute(
      new CheckThreadQuietQuery(task.thread),
    );
    const held = this.holds.holdReason(current) !== undefined;
    if (!quiet || openSubtasks || held) return nothing;
    if (agent !== task.agent) {
      const why = `the thread went quiet after ${agent}'s turn, without an answer from ${task.agent}`;
      return this.failTask.execute(new FailTaskCommand(task, why, true));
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
}
