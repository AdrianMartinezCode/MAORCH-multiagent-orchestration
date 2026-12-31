import { DomainError } from "../../../shared/domain.error.ts";
import type { TaskState } from "../model/task-state.ts";

/** A task in a state that does not take the action: it is over, or waits for no input. */
export class TaskStateError extends DomainError {
  readonly kind = "invalid";

  constructor(taskId: string, state: TaskState, wanted?: "input") {
    const why = wanted === "input" ? ", not waiting for input" : "";
    super(`task ${taskId} is ${state}${why}`);
  }
}
