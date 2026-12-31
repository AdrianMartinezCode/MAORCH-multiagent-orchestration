import type { ApprovalStore } from "../../../../ports/store/approval.ts";
import type { QuestionStore } from "../../../../ports/store/question.ts";
import { taskActionError } from "../../domain/model/task-action-check.ts";
import type { CheckTaskActionPort } from "../../ports/in/check-task-action.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { CheckTaskActionQuery } from "./check-task-action.query.ts";

/** Why `actor` may not take a task action, or null. */
export class CheckTaskActionUseCase implements CheckTaskActionPort {
  constructor(
    private readonly tasks: Pick<TaskRepository, "get" | "ofThread">,
    private readonly approvals: Pick<ApprovalStore, "pending">,
    private readonly questions: Pick<QuestionStore, "pending">,
  ) {}

  execute({ action, actor, thread }: CheckTaskActionQuery): string | null {
    const { tasks, approvals, questions } = this;
    return taskActionError(
      { tasks, approvals, questions },
      action,
      actor,
      thread,
    );
  }
}
