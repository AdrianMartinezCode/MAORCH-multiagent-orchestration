import type { MessageQueue } from "../../message/ports/out/message.queue.ts";
import type { UnitOfWork } from "../../shared/unit-of-work.ts";
import type { TurnResult } from "../../turn/domain/model/turn.ts";
import type { ReleaseTurnCommand } from "./release-turn.command.ts";
import type { ReleaseTurnPort } from "./release-turn.port.ts";

/**
 * What a runner reports for a turn that did not commit: cancelled when the
 * message is no longer claimed (the human cancelled it), otherwise released
 * back to the queue with `error`. A cancel cannot come between the two.
 */
export class ReleaseTurnUseCase implements ReleaseTurnPort {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly queue: Pick<MessageQueue, "get" | "release">,
  ) {}

  execute({ message, error, timedOut }: ReleaseTurnCommand): TurnResult {
    return this.unitOfWork.run(() => {
      const current = this.queue.get(message.id);
      if (current?.status !== "claimed") {
        return { status: "cancelled", error: current?.lastError ?? error };
      }
      // Back to queued; claimNext marks it failed once it used every attempt.
      this.queue.release(message.id, error);
      return { status: "released", error, ...(timedOut && { timedOut: true }) };
    });
  }
}
