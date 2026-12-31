import type { EndedThread } from "../../../message/domain/model/ended-thread.ts";
import type { Message } from "../../../message/domain/model/message.ts";
import type { UseCase } from "../../../shared/use-case.ts";
import type { FailTaskCommand } from "../../commands/fail-task/fail-task.command.ts";

/**
 * Fails a task and ends what it leaves behind. Runs inside the caller's
 * transaction; the notice and the cancelled threads are announced after it.
 */
export interface FailTaskPort
  extends UseCase<
    FailTaskCommand,
    { notice: Message | null; ended: EndedThread[] }
  > {}
