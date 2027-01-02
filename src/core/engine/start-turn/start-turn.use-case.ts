import type { StoredMessage } from "../../message/domain/model/message.ts";
import type { MessageQueue } from "../../message/ports/out/message.queue.ts";
import type { UnitOfWork } from "../../shared/unit-of-work.ts";
import { StartTaskRunCommand } from "../../task/commands/start-task-run/start-task-run.command.ts";
import type { StartTaskRunPort } from "../../task/ports/in/start-task-run.port.ts";
import type { StartTurnCommand } from "./start-turn.command.ts";
import type { StartTurnPort } from "./start-turn.port.ts";

/**
 * Starts the run of the task, if the message is still claimed: a cancel cannot
 * come between the check and the start. Returns the message as stored.
 */
export class StartTurnUseCase implements StartTurnPort {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly queue: Pick<MessageQueue, "get">,
    private readonly startTaskRun: StartTaskRunPort,
  ) {}

  execute({ message }: StartTurnCommand): StoredMessage | null {
    return this.unitOfWork.run(() => {
      const stored = this.queue.get(message.id);
      if (stored?.status === "claimed") {
        this.startTaskRun.execute(new StartTaskRunCommand(message));
      }
      return stored;
    });
  }
}
