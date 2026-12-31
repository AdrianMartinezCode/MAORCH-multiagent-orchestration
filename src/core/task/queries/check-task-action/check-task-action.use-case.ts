// Whether a caller may take an action on a task, by the task's own state.
import type { ApprovalRepository } from "../../../approval/ports/out/approval.repository.ts";
import type { Caller } from "../../../domain/caller.ts";
import type { Action } from "../../../domain/types.ts";
import type { QuestionRepository } from "../../../question/ports/out/question.repository.ts";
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
    private readonly approvals: Pick<ApprovalRepository, "pending">,
    private readonly questions: Pick<QuestionRepository, "pending">,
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
    const question = this.questions.pending().find((q) => q.thread === thread);
    const approval = this.approvals.pending().find((a) => a.thread === thread);
    return {
      ...(question && { question: question.id }),
      ...(approval && { approval: approval.id }),
    };
  }
}
