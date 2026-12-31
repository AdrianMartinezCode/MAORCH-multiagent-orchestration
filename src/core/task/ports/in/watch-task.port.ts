import type { UseCase } from "../../../shared/use-case.ts";
import type { Task } from "../../domain/model/task.ts";
import type { TaskEvent } from "../../domain/model/task-event.ts";
import type { WatchTaskQuery } from "../../queries/watch-task/watch-task.query.ts";

/** Throws TaskNotFoundError. */
export interface WatchTaskPort
  extends UseCase<
    WatchTaskQuery,
    Promise<{ events: TaskEvent[]; cursor: number; task: Task }>
  > {}
