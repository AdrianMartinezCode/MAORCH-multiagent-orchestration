// Whether a caller may take an action on a task, by the task's own state.
import type { ListPendingApprovalsPort } from "../../../approval/ports/in/list-pending-approvals.port.ts";
import { ListPendingApprovalsQuery } from "../../../approval/queries/list-pending-approvals/list-pending-approvals.query.ts";
import type { Action } from "../../../gate/domain/model/action.ts";
import type { ListPendingQuestionsPort } from "../../../question/ports/in/list-pending-questions.port.ts";
import { ListPendingQuestionsQuery } from "../../../question/queries/list-pending-questions/list-pending-questions.query.ts";
import type { Caller } from "../../../shared/caller.ts";
import type { DomainError } from "../../../shared/domain.error.ts";
import { InvalidTaskError } from "../../domain/errors/invalid-task.error.ts";
import { Task } from "../../domain/model/task.ts";
import {
  createRefusal,
  quietRefusal,
  replyRefusal,
  updateRefusal,
} from "../../domain/model/task-access.ts";
import { humanWaits } from "../../domain/model/task-run.ts";
import type { CheckTaskActionPort } from "../../ports/in/check-task-action.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { TaskHoldReader } from "../../ports/out/task-hold.reader.ts";
import type { CheckTaskActionQuery } from "./check-task-action.query.ts";

/**
 * Throws why `actor` may not take a task action. Checked before the gate: which
 * task an action touches is structure, not policy.
 */
export class CheckTaskActionUseCase implements CheckTaskActionPort {
  constructor(
    private readonly tasks: Pick<
      TaskRepository,
      "get" | "ofThread" | "eventsOfType"
    >,
    private readonly listPendingApprovals: ListPendingApprovalsPort,
    private readonly listPendingQuestions: ListPendingQuestionsPort,
    private readonly holds: TaskHoldReader,
  ) {}

  execute({ action, actor, thread }: CheckTaskActionQuery): void {
    const refusal = this.refusal(action, actor, thread);
    if (refusal) throw refusal;
  }

  /** Reads what the rule of the action needs, and asks it. */
  private refusal(
    action: Action,
    actor: Caller,
    thread: string | undefined,
  ): DomainError | null {
    switch (action.kind) {
      case "create_task":
        return createRefusal(action.agent, actor);
      case "update_task": {
        const task = thread === undefined ? null : this.tasks.ofThread(thread);
        const refusal = updateRefusal(task, actor);
        if (refusal || !task) return refusal;
        const events = this.tasks.eventsOfType(task.id, "task.state");
        const quiet = quietRefusal(task.id, action.state, events);
        if (quiet || action.state !== "completed") return quiet;
        return this.heldRefusal(task);
      }
      case "reply_task": {
        const task = this.existing(action.taskId);
        return replyRefusal(task, actor, this.waits(task.thread));
      }
      case "cancel_task":
        return Task.cancelRefusal(this.existing(action.taskId));
      default:
        return null;
    }
  }

  /** A held task is not completed by its agent; it may still fail. */
  private heldRefusal(task: Task): DomainError | null {
    const why = this.holds.holdReason(task);
    if (why === undefined) return null;
    return new InvalidTaskError(`task ${task.id} cannot be completed: ${why}`);
  }

  private existing(id: string): Task {
    const task = this.tasks.get(id);
    if (!task) throw new InvalidTaskError(`no task ${id}`);
    return task;
  }

  private waits(thread: string) {
    return humanWaits(
      thread,
      this.listPendingQuestions.execute(new ListPendingQuestionsQuery()),
      this.listPendingApprovals.execute(new ListPendingApprovalsQuery()),
    );
  }
}
