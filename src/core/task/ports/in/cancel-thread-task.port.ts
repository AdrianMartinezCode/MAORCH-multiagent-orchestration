import type { UseCase } from "../../../shared/use-case.ts";
import type { CancelThreadTaskCommand } from "../../commands/cancel-thread-task/cancel-thread-task.command.ts";
import type { CancelledThread } from "../../domain/model/task-change.ts";

/**
 * The human cancelled a task's thread (ADR 0058). Returns the subtasks'
 * threads it cancelled.
 */
export interface CancelThreadTaskPort
  extends UseCase<CancelThreadTaskCommand, CancelledThread[]> {}
