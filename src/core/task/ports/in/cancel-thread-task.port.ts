import type { EndedThread } from "../../../message/domain/model/ended-thread.ts";
import type { UseCase } from "../../../shared/use-case.ts";
import type { CancelThreadTaskCommand } from "../../commands/cancel-thread-task/cancel-thread-task.command.ts";

/**
 * The human cancelled a task's thread (ADR 0058). Returns the subtasks'
 * threads it cancelled.
 */
export interface CancelThreadTaskPort
  extends UseCase<CancelThreadTaskCommand, EndedThread[]> {}
