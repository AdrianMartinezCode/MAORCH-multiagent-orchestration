import type { UseCase } from "../../../shared/use-case.ts";
import type { RecordTaskEventCommand } from "../../commands/record-task-event/record-task-event.command.ts";

/**
 * Appends one event to a task. Synchronous, so it can run inside a caller's
 * transaction; it announces nothing beyond what the repository does.
 */
export interface RecordTaskEventPort
  extends UseCase<RecordTaskEventCommand, void> {}
