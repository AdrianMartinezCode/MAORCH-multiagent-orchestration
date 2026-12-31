// Stopping a thread's flow (ADR 0058): queued messages never run, running
// turns stop and commit nothing.

import type { Transactional } from "../../ports/store/store.ts";
import { AnnounceEndedThreadsCommand } from "../message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import { EndThreadCommand } from "../message/commands/end-thread/end-thread.command.ts";
import type { AnnounceEndedThreadsPort } from "../message/ports/in/announce-ended-threads.port.ts";
import type { EndThreadPort } from "../message/ports/in/end-thread.port.ts";
import type { Clock } from "../shared/clock.ts";
import type { EventPublisher } from "../shared/event.publisher.ts";
import type { EventSubscriber } from "../shared/event.subscriber.ts";
import { CancelThreadTaskCommand } from "../task/commands/cancel-thread-task/cancel-thread-task.command.ts";
import type { CancelThreadTaskPort } from "../task/ports/in/cancel-thread-task.port.ts";

export const CANCELLED = "cancelled by the human";

/**
 * Running turns by message id, so a cancel can stop them, and when each last
 * showed progress, so the watchdog can tell a stalled one (ADR 0117).
 */
export class CancelRegistry {
  private readonly running = new Map<string, AbortController>();
  private readonly beats = new Map<string, number>();

  constructor(private readonly clock: Clock) {}

  /** Called by the dispatcher when a turn starts; `done` when it ends. */
  start(messageId: string): AbortSignal {
    const controller = new AbortController();
    this.running.set(messageId, controller);
    this.beats.set(messageId, this.clock.now());
    return controller.signal;
  }

  /**
   * With the `signal` `start` returned, clears only that turn: a message
   * claimed again before its old turn wound down keeps its new entry.
   */
  done(messageId: string, signal?: AbortSignal): void {
    if (signal && this.running.get(messageId)?.signal !== signal) return;
    this.running.delete(messageId);
    this.beats.delete(messageId);
  }

  /** Turns running now. */
  get size(): number {
    return this.running.size;
  }

  /** When the running turn last started a model call or finished a tool call. */
  lastBeat(messageId: string): number | undefined {
    return this.beats.get(messageId);
  }

  /**
   * Aborts the turns of every `thread_cancelled` event, so a cancel from any
   * path (a turn's commit, a failed task) stops running work (ADR 0090). A
   * model call or tool result is a beat of its turn (ADR 0117). Returns the
   * unsubscribe function.
   */
  follow(events: EventSubscriber): () => void {
    return events.subscribe((e) => {
      if (e.type === "thread_cancelled") this.abort(e.messageIds);
      else if (
        (e.type === "model_call" || e.type === "tool_result") &&
        this.beats.has(e.messageId)
      ) {
        this.beats.set(e.messageId, this.clock.now());
      }
    });
  }

  /** Aborts the running turns among `messageIds`; returns how many there were. */
  abort(messageIds: readonly string[], reason = CANCELLED): number {
    let n = 0;
    for (const id of messageIds) {
      const c = this.running.get(id);
      if (c) {
        c.abort(new Error(reason));
        n += 1;
      }
    }
    return n;
  }
}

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
    cancels?: CancelRegistry;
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
