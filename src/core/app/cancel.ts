// Stopping a thread's flow (ADR 0058): queued messages never run, running
// turns stop and commit nothing.

import type { Transactional } from "../../ports/store/store.ts";
import {
  CANCELLED,
  type RunningTurnRegistry,
} from "../engine/running-turn.registry.ts";
import { AnnounceEndedThreadsCommand } from "../message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import { EndThreadCommand } from "../message/commands/end-thread/end-thread.command.ts";
import type { AnnounceEndedThreadsPort } from "../message/ports/in/announce-ended-threads.port.ts";
import type { EndThreadPort } from "../message/ports/in/end-thread.port.ts";
import type { EventPublisher } from "../shared/event.publisher.ts";
import { CancelThreadTaskCommand } from "../task/commands/cancel-thread-task/cancel-thread-task.command.ts";
import type { CancelThreadTaskPort } from "../task/ports/in/cancel-thread-task.port.ts";

/**
 * Cancels every queued or running message of a thread: they are marked failed
 * ("cancelled by the human") in one transaction, then running turns are
 * aborted. A turn that is not aborted in time still cannot commit, because
 * completing needs the message to be claimed (ADR 0014).
 */
export function cancelThread(
  deps: {
    store: Transactional;
    tasks: {
      cancelThreadTask: CancelThreadTaskPort;
      endThread: EndThreadPort;
      announceEndedThreads: AnnounceEndedThreadsPort;
    };
    cancels?: RunningTurnRegistry;
    events?: EventPublisher;
  },
  thread: string,
): { messageIds: string[]; stopped: number; dismissed: number } {
  const own = deps.store.transaction(() =>
    deps.tasks.endThread.execute(new EndThreadCommand(thread, CANCELLED)),
  );
  const stopped = deps.cancels?.abort(own.ids) ?? 0;
  // Tasks below this one stop too (ADR 0090).
  const subtasks = deps.tasks.cancelThreadTask.execute(
    new CancelThreadTaskCommand(thread),
  );
  const ended = [own, ...subtasks];
  deps.tasks.announceEndedThreads.execute(
    new AnnounceEndedThreadsCommand(ended),
  );
  const dismissed = ended.reduce(
    (n, c) => n + c.approvals.length + c.questions.length,
    0,
  );
  return { messageIds: [...own.ids], stopped, dismissed };
}
