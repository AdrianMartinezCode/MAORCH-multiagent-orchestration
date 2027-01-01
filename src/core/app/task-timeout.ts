// A task whose turn hit the runner's turn timer is resumed once, then fails
// (ADR 0116). The note the runners give the resumed turn.

import type { Repositories } from "../../ports/store/store.ts";
import type { Message } from "../message/domain/model/message.ts";
import { Task } from "../task/domain/model/task.ts";

/** Told to the agent on the one resumed turn after a timeout. */
export const RESUME_NOTE =
  "[runtime] Your last turn was stopped because it ran too long. Finish in short turns: commit your work first, then continue in small steps.";

/**
 * The note for a turn that resumes after a timeout: the task has exactly one
 * `run.timeout` and it was for this message. A second timeout fails the task,
 * so no later turn needs one.
 */
export function resumeNote(
  store: Pick<Repositories, "tasks">,
  message: Message,
): string | undefined {
  const id = Task.idOf(message.thread);
  if (!id) return undefined;
  const timeouts = store.tasks.eventsOfType(id, "run.timeout");
  return timeouts.length === 1 && timeouts[0]?.data.messageId === message.id
    ? RESUME_NOTE
    : undefined;
}

/** The note first, then the prompt. */
export const withNote = (note: string | undefined, prompt: string): string =>
  note === undefined ? prompt : `${note}\n\n${prompt}`;
