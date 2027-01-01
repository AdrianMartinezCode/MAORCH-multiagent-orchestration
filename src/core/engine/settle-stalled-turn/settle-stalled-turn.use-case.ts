import type { ActiveMessage } from "../../message/domain/model/message.ts";
import type { MessageQueue } from "../../message/ports/out/message.queue.ts";
import type { UnitOfWork } from "../../shared/unit-of-work.ts";
import { FailTaskCommand } from "../../task/commands/fail-task/fail-task.command.ts";
import { NotifyTaskCallerCommand } from "../../task/commands/notify-task-caller/notify-task-caller.command.ts";
import type { Task } from "../../task/domain/model/task.ts";
import {
  mayResume,
  type StallKind,
  stalledError,
  stalledResumedBody,
} from "../../task/domain/model/task-stall.ts";
import type { FailTaskPort } from "../../task/ports/in/fail-task.port.ts";
import type { NotifyTaskCallerPort } from "../../task/ports/in/notify-task-caller.port.ts";
import type { TaskRepository } from "../../task/ports/out/task.repository.ts";
import type { RunningTurnRegistry } from "../running-turn.registry.ts";
import type { SettleStalledTurnCommand } from "./settle-stalled-turn.command.ts";
import type {
  SettledStall,
  SettleStalledTurnPort,
} from "./settle-stalled-turn.port.ts";

/**
 * Resumes a silent message once (shared with timeouts), else fails the task
 * with `stalled: …`; either way records `run.stalled` and tells an agent
 * caller. The worktree is kept (ADR 0117).
 */
export class SettleStalledTurnUseCase implements SettleStalledTurnPort {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly queue: Pick<
      MessageQueue,
      "fail" | "get" | "maxAttempts" | "release"
    >,
    private readonly tasks: Pick<
      TaskRepository,
      "append" | "eventsOfType" | "ofThread"
    >,
    private readonly failTask: FailTaskPort,
    private readonly notifyTaskCaller: NotifyTaskCallerPort,
    private readonly runningTurns: Pick<RunningTurnRegistry, "lastBeat">,
  ) {}

  execute(command: SettleStalledTurnCommand): SettledStall | null {
    return this.unitOfWork.run(() => this.settle(command));
  }

  private settle({
    message,
    kind,
    minutes,
  }: SettleStalledTurnCommand): SettledStall | null {
    // An earlier stall of the same check may have ended this one.
    const current = this.queue.get(message.id);
    const task = this.tasks.ofThread(message.thread);
    if (current?.status !== message.status || task?.state !== "working") {
      return null;
    }
    const error = stalledError(kind, minutes);
    const resume = this.resumes(kind, current.attempts, task.id);
    const event = {
      messageId: message.id,
      agent: message.to,
      kind,
      error,
      minutes,
      resumed: resume,
    };
    if (resume) return this.resume(message, task, error, event);
    this.tasks.append(task.id, "run.stalled", event);
    this.queue.fail(message.id, error);
    return this.failTask.execute(
      new FailTaskCommand(task, `stalled: ${error}`),
    );
  }

  private resumes(kind: StallKind, attempts: number, taskId: string): boolean {
    const events = [
      ...this.tasks.eventsOfType(taskId, "run.timeout"),
      ...this.tasks.eventsOfType(taskId, "run.stalled"),
    ];
    return mayResume(kind, attempts, this.queue.maxAttempts, events);
  }

  private resume(
    message: ActiveMessage,
    task: Task,
    error: string,
    event: Record<string, unknown>,
  ): SettledStall {
    // A turn in this process is aborted after the transaction and releases the
    // message itself once it has wound down; releasing here would let the
    // dispatcher claim it again while the old turn still runs. Only an
    // orphaned claim has no turn to do it.
    if (this.runningTurns.lastBeat(message.id) === undefined) {
      this.queue.release(message.id, error);
    }
    this.tasks.append(task.id, "run.stalled", event);
    const notice = this.notifyTaskCaller.execute(
      new NotifyTaskCallerCommand(
        task,
        undefined,
        stalledResumedBody(task, error),
      ),
    );
    return { notice, ended: [] };
  }
}
