import type { UseCase } from "../../../shared/use-case.ts";
import type { Task } from "../../domain/model/task.ts";
import type { ListRecentTasksQuery } from "../../queries/list-recent-tasks/list-recent-tasks.query.ts";

/** Every task newest first, for the person: no caller narrows it. */
export interface ListRecentTasksPort
  extends UseCase<ListRecentTasksQuery, Task[]> {}
