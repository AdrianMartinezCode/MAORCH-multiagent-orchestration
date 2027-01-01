// What the turns of a task's thread leave behind: whether the thread still has
// work, and what a stopped run leads to.
import {
  isActiveStatus,
  type MessageStatus,
} from "../../../message/domain/model/message.ts";
import { Task } from "./task.ts";
import type { TaskState } from "./task-state.ts";

/** Whether the thread still has work queued or running. */
export function threadBusy(
  messages: readonly { status: MessageStatus }[],
): boolean {
  return messages.some((m) => isActiveStatus(m.status));
}

/** The oldest question and approval in `thread` that wait on the human, by id. */
export function humanWaits(
  thread: string,
  questions: readonly { id: string; thread: string }[],
  approvals: readonly { id: string; thread: string }[],
): { question?: string; approval?: string } {
  const question = questions.find((q) => q.thread === thread);
  const approval = approvals.find((a) => a.thread === thread);
  return {
    ...(question && { question: question.id }),
    ...(approval && { approval: approval.id }),
  };
}

/**
 * Whether a task waits on a task it created that is not final: its notice will
 * come back into the thread (ADR 0076).
 */
export function waitsOnSubtask(
  subtasks: readonly { state: TaskState }[],
): boolean {
  return subtasks.some((c) => !Task.isFinal(c.state));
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
