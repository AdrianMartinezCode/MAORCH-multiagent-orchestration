import type { MessageQueue } from "../../../../ports/store/queue.ts";
import type { RecordTaskToolCallPort } from "../../ports/in/record-task-tool-call.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { RecordTaskToolCallCommand } from "./record-task-tool-call.command.ts";

export class RecordTaskToolCallUseCase implements RecordTaskToolCallPort {
  constructor(
    readonly tasks: TaskRepository,
    readonly queue: Pick<MessageQueue, "get">,
  ) {}

  execute(_: RecordTaskToolCallCommand): void {
    throw new Error("not implemented");
  }
}
