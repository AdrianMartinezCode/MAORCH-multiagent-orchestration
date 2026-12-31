import type { UseCase } from "../../../shared/use-case.ts";
import type { TaskEvent } from "../../domain/model/task-event.ts";
import type { ListTaskEventsOfTypeQuery } from "../../queries/list-task-events-of-type/list-task-events-of-type.query.ts";

/** Every event of one type, oldest first. Whoever asks, so the caller checks access. */
export interface ListTaskEventsOfTypePort
  extends UseCase<ListTaskEventsOfTypeQuery, TaskEvent[]> {}
