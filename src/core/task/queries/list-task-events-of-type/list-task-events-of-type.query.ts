import type { TaskEventType } from "../../domain/model/task-event.ts";

export class ListTaskEventsOfTypeQuery {
  constructor(
    readonly id: string,
    readonly type: TaskEventType,
  ) {}
}
