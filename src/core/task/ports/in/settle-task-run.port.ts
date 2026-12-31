import type { Envelope } from "../../../domain/types.ts";
import type { UseCase } from "../../../shared/use-case.ts";
import type { SettleTaskRunCommand } from "../../commands/settle-task-run/settle-task-run.command.ts";
import type { CancelledThread } from "../../domain/model/task-change.ts";

/** A turn in a task's thread committed. Runs inside its transaction. */
export interface SettleTaskRunPort
  extends UseCase<
    SettleTaskRunCommand,
    { notice: Envelope | null; ended: CancelledThread[] }
  > {}
