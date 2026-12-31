// Whether a caller may take an action on a task, by the task's own state.
import type { ListPendingApprovalsPort } from "../../../approval/ports/in/list-pending-approvals.port.ts";
import { ListPendingApprovalsQuery } from "../../../approval/queries/list-pending-approvals/list-pending-approvals.query.ts";
import type { Caller } from "../../../domain/caller.ts";
import type { Action } from "../../../gate/domain/model/action.ts";
import type { ListPendingQuestionsPort } from "../../../question/ports/in/list-pending-questions.port.ts";
import { ListPendingQuestionsQuery } from "../../../question/queries/list-pending-questions/list-pending-questions.query.ts";
import type { DomainError } from "../../../shared/domain.error.ts";
import { InvalidTaskError } from "../../domain/errors/invalid-task.error.ts";
import type { Task } from "../../domain/model/task.ts";
import {
  cancelRefusal,
  createRefusal,
  replyRefusal,
  updateRefusal,
} from "../../domain/model/task-access.ts";
import type { CheckTaskActionPort } from "../../ports/in/check-task-action.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { CheckTaskActionQuery } from "./check-task-action.query.ts";

/**
 * Throws why `actor` may not take a task action. Checked before the gate: which
 * task an action touches is structure, not policy.
 */
export class CheckTaskActionUseCase implements CheckTaskActionPort {
  constructor(
    private readonly tasks: Pick<TaskRepository, "get" | "ofThread">,
    private readonly listPendingApprovals: ListPendingApprovalsPort,
    private readonly listPendingQuestions: ListPendingQuestionsPort,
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
        return updateRefusal(task, actor);
      }
      case "reply_task": {
        const task = this.existing(action.taskId);
        return replyRefusal(task, actor, this.waits(task.thread));
      }
      case "cancel_task":
        return cancelRefusal(this.existing(action.taskId));
      default:
        return null;
    }
  }

  private existing(id: string): Task {
    const task = this.tasks.get(id);
    if (!task) throw new InvalidTaskError(`no task ${id}`);
    return task;
  }

  /** The oldest question and approval in the thread that wait on the human. */
  private waits(thread: string): { question?: string; approval?: string } {
    const question = this.listPendingQuestions
      .execute(new ListPendingQuestionsQuery())
      .find((q) => q.thread === thread);
    const approval = this.listPendingApprovals
      .execute(new ListPendingApprovalsQuery())
      .find((a) => a.thread === thread);
    return {
      ...(question && { question: question.id }),
      ...(approval && { approval: approval.id }),
    };
  }
}
