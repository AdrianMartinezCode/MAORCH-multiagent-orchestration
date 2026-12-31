// What the turns of a task's thread leave behind: whether the thread still has
// work, and what a stopped run leads to.
import type { MessageStatus } from "../../../message/domain/model/message.ts";

/** Whether the thread still has work queued or running. */
export function threadBusy(
  messages: readonly { status: MessageStatus }[],
): boolean {
  return messages.some((m) => m.status === "queued" || m.status === "claimed");
}

/**
 * What a run that did not commit leads to. A turn the runner's timer stopped is
 * resumed once; the second one fails the task even with attempts left (ADR
 * 0116). A released message that used its last attempt is failed now rather
 * than on the next claim, so the task fails with its real error.
 */
export function stoppedRun({
  status,
  timedOut,
  earlierTimeouts,
  stored,
  maxAttempts,
}: {
  status: "released" | "failed" | "cancelled";
  timedOut: boolean;
  earlierTimeouts: number;
  /** The run's message as the queue holds it. */
  stored: { status: MessageStatus; attempts: number } | null;
  maxAttempts: number;
}) {
  const released = status === "released";
  /** Which timeout of the task this is, or 0 when it is none. */
  const timeouts = timedOut && released ? earlierTimeouts + 1 : 0;
  const queued = stored?.status === "queued";
  const spent = stored !== null && stored.attempts >= maxAttempts;
  const failTask = timeouts >= 2;
  return {
    timeouts,
    // Only when the message stays queued for another attempt.
    resumed: timeouts === 1 && queued && !spent,
    failMessage: released && queued && (failTask || spent),
    failTask,
  };
}
