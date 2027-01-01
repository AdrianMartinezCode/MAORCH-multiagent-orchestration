import type { UseCase } from "../../../shared/use-case.ts";
import type { TaskEvent } from "../../domain/model/task-event.ts";
import type { ListLatestTaskEventsQuery } from "../../queries/list-latest-task-events/list-latest-task-events.query.ts";

/** A task's last events, oldest first. Whoever asks, so the caller checks access. */
export interface ListLatestTaskEventsPort
  extends UseCase<ListLatestTaskEventsQuery, TaskEvent[]> {}
