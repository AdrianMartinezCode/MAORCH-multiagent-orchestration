import type { UseCase } from "../../../shared/use-case.ts";
import type { TaskEvent } from "../../domain/model/task-event.ts";
import type { ReadTaskEventsQuery } from "../../queries/read-task-events/read-task-events.query.ts";

export type TaskEvents = {
  events: TaskEvent[];
  /** The task is in a final state. */
  ended: boolean;
};

/** For the person, who reads any task. Throws TaskNotFoundError. */
export interface ReadTaskEventsPort
  extends UseCase<ReadTaskEventsQuery, TaskEvents> {}
