import { DomainError } from "../../../../core/shared/domain.error.ts";
import type { TaskState } from "../../../../core/task/domain/model/task-state.ts";

export class TaskNotEndedError extends DomainError {
  readonly kind = "invalid";

  constructor(task: { id: string; state: TaskState }) {
    super(`task ${task.id} is ${task.state}; give feedback once it has ended`);
  }
}
