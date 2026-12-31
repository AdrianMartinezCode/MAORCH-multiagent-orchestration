import { AnnounceEndedThreadsCommand } from "../../message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import { EndThreadCommand } from "../../message/commands/end-thread/end-thread.command.ts";
import type { AnnounceEndedThreadsPort } from "../../message/ports/in/announce-ended-threads.port.ts";
import type { EndThreadPort } from "../../message/ports/in/end-thread.port.ts";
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
 * ("cancelled by the human") in one transaction, then running turns are
 * aborted. A turn that is not aborted in time still cannot commit, because
 * completing needs the message to be claimed (ADR 0014).
 */
export class CancelThreadUseCase implements CancelThreadPort {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly endThread: EndThreadPort,
    private readonly cancelThreadTask: CancelThreadTaskPort,
    private readonly announceEndedThreads: AnnounceEndedThreadsPort,
    /** The CLI runs no turns, so it has none to stop. */
    private readonly runningTurns?: Pick<RunningTurnRegistry, "abort">,
  ) {}

  execute({ thread }: CancelThreadCommand): CancelledThread {
    const own = this.unitOfWork.run(() =>
      this.endThread.execute(new EndThreadCommand(thread, CANCELLED)),
    );
    const stopped = this.runningTurns?.abort(own.ids) ?? 0;
    // Tasks below this one stop too (ADR 0090).
    const subtasks = this.cancelThreadTask.execute(
      new CancelThreadTaskCommand(thread),
    );
    const ended = [own, ...subtasks];
    this.announceEndedThreads.execute(new AnnounceEndedThreadsCommand(ended));
    const dismissed = ended.reduce(
      (n, c) => n + c.approvals.length + c.questions.length,
      0,
    );
    return { messageIds: [...own.ids], stopped, dismissed };
  }
}
