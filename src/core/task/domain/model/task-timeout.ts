// A task whose turn hit the runner's turn timer is resumed once, then fails
// (ADR 0116). The notes the runners give about it.

import type { TaskEvent } from "./task-event.ts";

/** The runners' turn timer. */
export const TURN_TIMEOUT_MS = 15 * 60 * 1000;

/** Told to the agent on the one resumed turn after a timeout. */
export const RESUME_NOTE = `[runtime] Your last turn was stopped after ${TURN_TIMEOUT_MS / 60_000} minutes, the limit of one turn, and a second stop fails the task. Finish in short turns and do not start a full test run. If your work is committed, or you are done and changed no files, report now and say what you did not run. Otherwise commit your work first, if you changed files, then continue in small steps.`;

/** Told to the agent on a task's first turn, with its runner's turn timer (ADR 0215). */
export const limitNote = (timeoutMs: number) =>
  `[runtime] A turn is stopped after ${timeoutMs / 60_000} minutes, and the task fails on the second stop. Commit each finished piece, and do not start a run that may not finish in time.`;

/**
 * The note for a turn that resumes after a timeout: the task has exactly one
 * `run.timeout` and it was for this message. A second timeout fails the task,
 * so no later turn needs one. `timeouts` are the task's `run.timeout` events.
 */
export function resumeNote(
  timeouts: readonly TaskEvent[],
  messageId: string,
): string | undefined {
  return timeouts.length === 1 && timeouts[0]?.data.messageId === messageId
    ? RESUME_NOTE
    : undefined;
}

/** The note first, then the prompt. */
export const withNote = (note: string | undefined, prompt: string): string =>
  note === undefined ? prompt : `${note}\n\n${prompt}`;
