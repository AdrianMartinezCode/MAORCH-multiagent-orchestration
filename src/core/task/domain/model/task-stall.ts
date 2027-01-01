// A task whose message sits queued and unclaimed, or claimed with no progress,
// for too long is resumed once or failed, so it is never left `working`
// forever (ADR 0117).

import type { ActiveMessage } from "../../../message/domain/model/message.ts";
import type { Task } from "./task.ts";
import type { TaskEvent } from "./task-event.ts";

const MINUTE = 60_000;

/**
 * `silent`: claimed, with no model call or tool result for the limit.
 * `unclaimed`: queued for the limit while its agent is idle and a slot is free.
 */
export type StallKind = "silent" | "unclaimed";

export type Stalled = {
  message: ActiveMessage;
  task: Task;
  kind: StallKind;
  minutes: number;
};

export type StallCheck = {
  /** Every queued or claimed message, with the task of its thread. */
  active: readonly { message: ActiveMessage; task: Task | null }[];
  /** When the turn of a message last made progress; none without a turn here. */
  lastBeat: (messageId: string) => number | undefined;
  nowMs: number;
  stallMs: number;
  /** Whether the dispatcher could start one more turn. */
  freeSlots: boolean;
  /** While true the dispatcher claims nothing on purpose. */
  holding: boolean;
};

/**
 * The messages of working tasks that stalled at `nowMs`. A task still
 * `submitted` is a fair wait at `max_concurrent_tasks`, as is an agent busy
 * with another message, every slot taken or a dispatcher on hold.
 */
export function stalledWork(check: StallCheck): Stalled[] {
  const { active, nowMs, stallMs } = check;
  const claimedBy = new Set(
    active
      .filter(({ message }) => message.status === "claimed")
      .map(({ message }) => message.to),
  );
  const out: Stalled[] = [];
  for (const { message, task } of active) {
    if (task?.state !== "working") continue;
    let since: number;
    let kind: StallKind;
    if (message.status === "claimed") {
      // A claim with no turn in this process counts as silent from its claim.
      since = check.lastBeat(message.id) ?? Date.parse(message.updatedAt);
      kind = "silent";
    } else if (
      message.status === "queued" &&
      !check.holding &&
      !claimedBy.has(message.to) &&
      check.freeSlots
    ) {
      since = Date.parse(message.updatedAt);
      kind = "unclaimed";
    } else continue;
    if (nowMs - since > stallMs) {
      const minutes = Math.floor((nowMs - since) / MINUTE);
      out.push({ message, task, kind, minutes });
    }
  }
  return out;
}

/** Resumes the task has used: timeouts and stalls that put the message back in the queue. */
export function resumesUsed(events: readonly TaskEvent[]): number {
  return events.filter(
    (e) =>
      // Events written before `resumed` existed have no flag: they were resumes.
      (e.type === "run.timeout" && e.data.resumed !== false) ||
      (e.type === "run.stalled" && e.data.resumed === true),
  ).length;
}

/** Whether a stall is resumed: a silent one, once, with an attempt left. */
export function mayResume(
  kind: StallKind,
  attempts: number,
  maxAttempts: number,
  events: readonly TaskEvent[],
): boolean {
  return (
    kind === "silent" && attempts < maxAttempts && resumesUsed(events) === 0
  );
}

/** What the task fails with after the stall's own text. */
export const stalledError = (kind: StallKind, minutes: number): string =>
  kind === "unclaimed"
    ? `queued ${minutes} min without being claimed`
    : `no progress for ${minutes} min`;

/** What an agent caller reads when its task was resumed after a stall. */
export const stalledResumedBody = (task: Task, error: string): string =>
  `Task ${task.id} (${task.agent}) stalled (${error}) and was resumed once. Nothing to do; it fails if it stalls again.`;
