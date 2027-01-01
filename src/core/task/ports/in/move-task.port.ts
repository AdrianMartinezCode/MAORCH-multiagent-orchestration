import type { UseCase } from "../../../shared/use-case.ts";
import type { MoveTaskCommand } from "../../commands/move-task/move-task.command.ts";
import type { Task } from "../../domain/model/task.ts";

/**
 * Moves a task and records its `task.state` event. Returns the moved task, or
 * null when the task is gone or the move is not allowed.
 */
export interface MoveTaskPort extends UseCase<MoveTaskCommand, Task | null> {}
