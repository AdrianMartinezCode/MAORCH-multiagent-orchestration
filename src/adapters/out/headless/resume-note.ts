import type { Message } from "../../../core/message/domain/model/message.ts";
import { Task } from "../../../core/task/domain/model/task.ts";
import {
  limitNote,
  resumeNote,
} from "../../../core/task/domain/model/task-timeout.ts";
import type { TaskRepository } from "../../../core/task/ports/out/task.repository.ts";

/** What to tell a run of a message whose task already timed out on it. */
export function resumeNoteFor(
  tasks: Pick<TaskRepository, "eventsOfType">,
  message: Message,
) {
  const taskId = Task.idOf(message.thread);
  const timeouts = taskId ? tasks.eventsOfType(taskId, "run.timeout") : [];
  return resumeNote(timeouts, message.id);
}

/**
 * The notes about the turn timer for a run of a message: `resume` after a
 * timeout, else `limit` on a task's first turn (ADR 0215).
 */
export function timeoutNotesFor(
  tasks: Pick<TaskRepository, "eventsOfType">,
  message: Message,
  timeoutMs: number,
) {
  const resume = resumeNoteFor(tasks, message);
  // Only creating a task sends a `task` message: its first turn.
  const first = message.kind === "task" && Task.idOf(message.thread) !== null;
  return {
    resume,
    limit: first && !resume ? limitNote(timeoutMs) : undefined,
  };
}
