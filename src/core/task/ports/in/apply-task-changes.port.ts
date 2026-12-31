import type { UseCase } from "../../../shared/use-case.ts";
import type { ApplyTaskChangesCommand } from "../../commands/apply-task-changes/apply-task-changes.command.ts";
import type { TaskChangeResult } from "../../domain/model/task-change.ts";

/**
 * The only code that creates a task, replies to it, updates it or cancels it.
 * Runs inside the caller's transaction.
 */
export interface ApplyTaskChangesPort
  extends UseCase<ApplyTaskChangesCommand, TaskChangeResult> {}
