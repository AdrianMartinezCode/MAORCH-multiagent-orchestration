// Watches for tasks whose work stopped moving, on the clock's interval
// (ADR 0117). What a stall is: `core/task/domain/model/task-stall.ts`.

import { AnnounceEndedThreadsCommand } from "../message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import type { AnnounceEndedThreadsPort } from "../message/ports/in/announce-ended-threads.port.ts";
import type { MessageQueue } from "../message/ports/out/message.queue.ts";
import type { Clock } from "../shared/clock.ts";
import type { EventPublisher } from "../shared/event.publisher.ts";
import {
  type Stalled,
  stalledError,
  stalledWork,
} from "../task/domain/model/task-stall.ts";
import type { FindThreadTaskPort } from "../task/ports/in/find-thread-task.port.ts";
import { FindThreadTaskQuery } from "../task/queries/find-thread-task/find-thread-task.query.ts";
import type { RunningTurnRegistry } from "./running-turn.registry.ts";
import { SettleStalledTurnCommand } from "./settle-stalled-turn/settle-stalled-turn.command.ts";
import type { SettleStalledTurnPort } from "./settle-stalled-turn/settle-stalled-turn.port.ts";

/** Minutes without progress before a task counts as stalled; above the runners' 15-minute turn timer (ADR 0116). */
export const STALL_MINUTES_DEFAULT = 20;

const MINUTE = 60_000;

export type WatchdogDeps = {
  queue: Pick<MessageQueue, "activeBefore">;
  findThreadTask: FindThreadTaskPort;
  settleStalledTurn: SettleStalledTurnPort;
  announceEndedThreads: AnnounceEndedThreadsPort;
  cancels: RunningTurnRegistry;
  events?: EventPublisher | undefined;
  /** The limit in ms; 0 turns the watchdog off. */
  stallMs: number;
  /** Turns the dispatcher runs at once: a full house is a fair wait. */
  parallel: number;
  /** While true the dispatcher claims nothing on purpose: a fair wait too. */
  holding?: (() => boolean) | undefined;
  clock: Clock;
};

export class WatchdogProcess {
  constructor(private readonly deps: WatchdogDeps) {}

  /**
   * Checks on the clock's interval (it does not keep the process alive) of the
   * shorter of a minute and a quarter of the limit. Returns the stop function;
   * with `stallMs` 0 nothing starts.
   */
  start(): () => void {
    const { clock, stallMs } = this.deps;
    if (stallMs <= 0) return () => {};
    return clock.every(Math.min(MINUTE, stallMs / 4), () => {
      try {
        this.check();
      } catch (err) {
        process.stderr.write(`watchdog: ${String(err)}\n`);
      }
    });
  }

  /** Finds and acts on what stalled at `nowMs`; returns what it found. */
  check(nowMs: number = this.deps.clock.now()): Stalled[] {
    const stalled = this.find(nowMs);
    for (const one of stalled) this.act(one);
    return stalled;
  }

  private find(nowMs: number): Stalled[] {
    const { queue, findThreadTask, cancels, stallMs, parallel } = this.deps;
    // Everything queued or claimed: an agent's other claimed message may be recent.
    const messages = queue.activeBefore(new Date(nowMs + 1000).toISOString());
    const holding = this.deps.holding?.() ?? false;
    return stalledWork({
      active: messages.map((message) => ({
        message,
        task: findThreadTask.execute(new FindThreadTaskQuery(message.thread)),
        lastBeat: cancels.lastBeat(message.id),
      })),
      nowMs,
      stallMs,
      freeSlots: cancels.size < parallel,
      holding,
    });
  }

  private act({ message, kind, minutes }: Stalled): void {
    const { settleStalledTurn, cancels, events } = this.deps;
    const outcome = settleStalledTurn.execute(
      new SettleStalledTurnCommand(message, kind, minutes),
    );
    if (!outcome) return;
    // A resumed turn's runner releases its claim; a failed one finds the
    // message no longer claimed and reports `cancelled`.
    cancels.abort([message.id], `stalled: ${stalledError(kind, minutes)}`);
    this.deps.announceEndedThreads.execute(
      new AnnounceEndedThreadsCommand(outcome.ended),
    );
    if (outcome.notice) {
      events?.publish({ type: "message_queued", message: outcome.notice });
    }
  }
}
