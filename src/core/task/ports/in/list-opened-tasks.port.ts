import type { UseCase } from "../../../shared/use-case.ts";
import type { Task } from "../../domain/model/task.ts";
import type { ListOpenedTasksQuery } from "../../queries/list-opened-tasks/list-opened-tasks.query.ts";

/** The tasks the server opened for a conversation, oldest first. */
export interface ListOpenedTasksPort
  extends UseCase<ListOpenedTasksQuery, Task[]> {}
