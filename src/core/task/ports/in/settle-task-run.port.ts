import type { EndedThread } from "../../../message/domain/model/ended-thread.ts";
import type { Message } from "../../../message/domain/model/message.ts";
import type { UseCase } from "../../../shared/use-case.ts";
import type { SettleTaskRunCommand } from "../../commands/settle-task-run/settle-task-run.command.ts";

/** A turn in a task's thread committed. Runs inside its transaction. */
export interface SettleTaskRunPort
  extends UseCase<
    SettleTaskRunCommand,
    { notice: Message | null; ended: EndedThread[] }
  > {}
