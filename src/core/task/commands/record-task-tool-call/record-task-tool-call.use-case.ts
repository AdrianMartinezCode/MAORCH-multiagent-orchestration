import type { MessageQueue } from "../../../message/ports/out/message.queue.ts";
import type { RecordTaskToolCallPort } from "../../ports/in/record-task-tool-call.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { RecordTaskToolCallCommand } from "./record-task-tool-call.command.ts";

/** Stores each tool call made in a task's thread as a `tool.called` event. */
export class RecordTaskToolCallUseCase implements RecordTaskToolCallPort {
  constructor(
    private readonly tasks: Pick<TaskRepository, "ofThread" | "append">,
    private readonly queue: Pick<MessageQueue, "get">,
  ) {}

  execute({
    messageId,
    agent,
    call,
    decision,
    parent,
  }: RecordTaskToolCallCommand): void {
    const message = this.queue.get(messageId);
    const task = message && this.tasks.ofThread(message.thread);
    if (!task) return;
    this.tasks.append(task.id, "tool.called", {
      agent,
      name: call.name,
      ...(decision && {
        decision: decision.decision,
        rule: decision.rule,
      }),
      ...(parent && { parent }),
    });
  }
}
