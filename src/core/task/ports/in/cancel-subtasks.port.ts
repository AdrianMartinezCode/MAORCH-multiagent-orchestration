import type { UseCase } from "../../../shared/use-case.ts";
import type { CancelSubtasksCommand } from "../../commands/cancel-subtasks/cancel-subtasks.command.ts";
import type { CancelledThread } from "../../domain/model/task-change.ts";

/**
 * Cancels every task below one that is not final. Runs inside the caller's
 * transaction; returns the threads it cancelled.
 */
export interface CancelSubtasksPort
  extends UseCase<CancelSubtasksCommand, CancelledThread[]> {}
