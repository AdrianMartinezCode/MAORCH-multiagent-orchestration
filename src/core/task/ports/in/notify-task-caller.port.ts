import type { Message } from "../../../message/domain/model/message.ts";
import type { UseCase } from "../../../shared/use-case.ts";
import type { NotifyTaskCallerCommand } from "../../commands/notify-task-caller/notify-task-caller.command.ts";

/** Posts the task's news to an agent caller's inbox; null for other callers. */
export interface NotifyTaskCallerPort
  extends UseCase<NotifyTaskCallerCommand, Message | null> {}
