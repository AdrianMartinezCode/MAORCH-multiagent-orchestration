import { AnnounceEndedThreadsCommand } from "../../message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import { EndThreadCommand } from "../../message/commands/end-thread/end-thread.command.ts";
import type { AnnounceEndedThreadsPort } from "../../message/ports/in/announce-ended-threads.port.ts";
import type { EndThreadPort } from "../../message/ports/in/end-thread.port.ts";
import type { EventPublisher } from "../../shared/event.publisher.ts";
import type { UnitOfWork } from "../../shared/unit-of-work.ts";
import { CancelThreadTaskCommand } from "../../task/commands/cancel-thread-task/cancel-thread-task.command.ts";
import type { CancelThreadTaskPort } from "../../task/ports/in/cancel-thread-task.port.ts";
import {
  CANCELLED,
  type RunningTurnRegistry,
} from "../running-turn.registry.ts";
import type { CancelThreadCommand } from "./cancel-thread.command.ts";
import type {
  CancelledThread,
  CancelThreadPort,
} from "./cancel-thread.port.ts";

/**
 * Cancels every queued or running message of a thread: they are marked failed
 * ("cancelled by the human") and the thread's task and its subtasks are
 * canceled (ADR 0090), all in one transaction. Then running turns are
 * aborted and the caller's notice published. A turn that is not aborted in
 * time still cannot commit, because completing needs the message to be
 * claimed (ADR 0014).
 */
export class CancelThreadUseCase implements CancelThreadPort {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly endThread: EndThreadPort,
    private readonly cancelThreadTask: CancelThreadTaskPort,
    private readonly announceEndedThreads: AnnounceEndedThreadsPort,
    private readonly events: EventPublisher,
    /** The CLI runs no turns, so it has none to stop. */
    private readonly runningTurns?: Pick<RunningTurnRegistry, "abort">,
  ) {}

  execute({ thread }: CancelThreadCommand): CancelledThread {
    const { own, notice, subtasks } = this.unitOfWork.run(() => ({
      own: this.endThread.execute(new EndThreadCommand(thread, CANCELLED)),
      ...this.cancelThreadTask.execute(new CancelThreadTaskCommand(thread)),
    }));
    const stopped = this.runningTurns?.abort(own.ids) ?? 0;
    if (notice)
      this.events.publish({ type: "message_queued", message: notice });
    const ended = [own, ...subtasks];
    this.announceEndedThreads.execute(new AnnounceEndedThreadsCommand(ended));
    const dismissed = ended.reduce(
      (n, c) => n + c.approvals.length + c.questions.length,
      0,
    );
    return { messageIds: [...own.ids], stopped, dismissed };
  }
}
