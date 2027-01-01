// A task whose turn hit the runner's turn timer is resumed once, then fails
// (ADR 0116). The note the runners give the resumed turn.

import type { TaskEvent } from "./task-event.ts";

/** Told to the agent on the one resumed turn after a timeout. */
export const RESUME_NOTE =
  "[runtime] Your last turn was stopped because it ran too long. Finish in short turns: commit your work first, then continue in small steps.";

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
