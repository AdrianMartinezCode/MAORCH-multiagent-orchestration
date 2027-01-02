import type { Task } from "../../domain/model/task.ts";

/** Whether a feature says the task waits on something of its own (ADR 0198). */
export interface TaskHoldReader {
  /** Why the task is held, in the feature's words; undefined when none holds it. */
  holdReason(task: Task): string | undefined;
}
