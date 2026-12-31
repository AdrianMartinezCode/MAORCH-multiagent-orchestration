import type { Task } from "../../domain/model/task.ts";

/** Whether a feature says the task waits on something of its own (ADR 0198). */
export interface TaskHoldReader {
  isHeld(task: Task): boolean;
}
