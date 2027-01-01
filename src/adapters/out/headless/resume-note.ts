import type { Message } from "../../../core/message/domain/model/message.ts";
import { Task } from "../../../core/task/domain/model/task.ts";
import { resumeNote } from "../../../core/task/domain/model/task-timeout.ts";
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
