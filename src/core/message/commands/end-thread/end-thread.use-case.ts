import type { EndedThread } from "../../domain/model/ended-thread.ts";
import type { DismissThreadWaitsPort } from "../../ports/in/dismiss-thread-waits.port.ts";
import type { EndThreadPort } from "../../ports/in/end-thread.port.ts";
import type { MessageQueue } from "../../ports/out/message.queue.ts";
import { DismissThreadWaitsCommand } from "../dismiss-thread-waits/dismiss-thread-waits.command.ts";
import type { EndThreadCommand } from "./end-thread.command.ts";

/** Runs inside the caller's transaction and publishes nothing. */
export class EndThreadUseCase implements EndThreadPort {
  constructor(
    private readonly queue: Pick<MessageQueue, "cancelThread">,
    private readonly dismissThreadWaits: DismissThreadWaitsPort,
  ) {}

  execute({ thread, reason }: EndThreadCommand): EndedThread {
    const ids = this.queue.cancelThread(thread, reason);
    const waits = this.dismissThreadWaits.execute(
      new DismissThreadWaitsCommand(thread, reason),
    );
    return { thread, ids, ...waits };
  }
}
