import type { MessageQueue } from "../../../../ports/store/queue.ts";
import type { Envelope } from "../../../domain/types.ts";
import type { NotifyTaskCallerPort } from "../../ports/in/notify-task-caller.port.ts";
import type { NotifyTaskCallerCommand } from "./notify-task-caller.command.ts";

export class NotifyTaskCallerUseCase implements NotifyTaskCallerPort {
  constructor(readonly queue: Pick<MessageQueue, "enqueue">) {}

  execute(_: NotifyTaskCallerCommand): Envelope | null {
    throw new Error("not implemented");
  }
}
