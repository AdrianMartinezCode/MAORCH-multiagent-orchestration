import type { MessageQueue } from "../../message/ports/out/message.queue.ts";
import type { UnitOfWork } from "../../shared/unit-of-work.ts";
import type { TurnResult } from "../../turn/domain/model/turn.ts";
import type { FailTurnCommand } from "./fail-turn.command.ts";
import type { FailTurnPort } from "./fail-turn.port.ts";

/**
 * What a runner reports for a turn that no retry can help: cancelled when the
 * message is no longer claimed (the human cancelled it), otherwise failed for
 * good with `error`. A cancel cannot come between the two.
 */
export class FailTurnUseCase implements FailTurnPort {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly queue: Pick<MessageQueue, "get" | "fail">,
  ) {}

  execute({ message, error }: FailTurnCommand): TurnResult {
    return this.unitOfWork.run(() => {
      const current = this.queue.get(message.id);
      if (current?.status !== "claimed") {
        return { status: "cancelled", error: current?.lastError ?? error };
      }
      this.queue.fail(message.id, error);
      return { status: "failed", error };
    });
  }
}
