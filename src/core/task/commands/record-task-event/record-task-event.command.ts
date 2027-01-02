import type { TaskEventType } from "../../domain/model/task-event.ts";

export class RecordTaskEventCommand {
  constructor(
    readonly taskId: string,
    readonly type: TaskEventType,
    readonly data?: Record<string, unknown>,
  ) {}
}
