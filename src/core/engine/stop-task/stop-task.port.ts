import type { UseCase } from "../../shared/use-case.ts";
import type { Task } from "../../task/domain/model/task.ts";
import type { StopTaskCommand } from "./stop-task.command.ts";

/**
 * Cancels a task's thread and returns the task as it is afterwards. Throws
 * TaskNotFoundError.
 */
export interface StopTaskPort extends UseCase<StopTaskCommand, Task> {}
