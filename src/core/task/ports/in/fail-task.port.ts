import type { Envelope } from "../../../domain/types.ts";
import type { UseCase } from "../../../shared/use-case.ts";
import type { FailTaskCommand } from "../../commands/fail-task/fail-task.command.ts";
import type { CancelledThread } from "../../domain/model/task-change.ts";

/**
 * Fails a task and ends what it leaves behind. Runs inside the caller's
 * transaction; the notice and the cancelled threads are announced after it.
 */
export interface FailTaskPort
  extends UseCase<
    FailTaskCommand,
    { notice: Envelope | null; ended: CancelledThread[] }
  > {}
