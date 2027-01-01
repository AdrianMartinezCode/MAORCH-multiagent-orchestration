import type { MessageQueue } from "../../message/ports/out/message.queue.ts";
import type { UnitOfWork } from "../../shared/unit-of-work.ts";
import type { UnclaimTurnCommand } from "./unclaim-turn.command.ts";
import type { UnclaimTurnPort } from "./unclaim-turn.port.ts";

/**
 * Puts a claimed message back in the queue with its attempt. A message
 * cancelled meanwhile stays as the cancel left it.
 */
export class UnclaimTurnUseCase implements UnclaimTurnPort {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly queue: Pick<MessageQueue, "get" | "unclaim">,
  ) {}

  execute({ messageId }: UnclaimTurnCommand): void {
    this.unitOfWork.run(() => {
      if (this.queue.get(messageId)?.status === "claimed") {
        this.queue.unclaim(messageId);
      }
    });
  }
}
