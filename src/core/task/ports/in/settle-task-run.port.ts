import type { Envelope } from "../../../domain/message.ts";
import type { EndedThread } from "../../../message/domain/model/ended-thread.ts";
import type { UseCase } from "../../../shared/use-case.ts";
import type { SettleTaskRunCommand } from "../../commands/settle-task-run/settle-task-run.command.ts";

/** A turn in a task's thread committed. Runs inside its transaction. */
export interface SettleTaskRunPort
  extends UseCase<
    SettleTaskRunCommand,
    { notice: Envelope | null; ended: EndedThread[] }
  > {}
