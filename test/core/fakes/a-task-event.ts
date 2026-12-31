import type { TaskEvent } from "../../../src/core/task/domain/model/task-event.ts";

export function aTaskEvent(over: Partial<TaskEvent> = {}): TaskEvent {
  return {
    taskId: "t_1",
    seq: 1,
    type: "message",
    data: {},
    at: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}
