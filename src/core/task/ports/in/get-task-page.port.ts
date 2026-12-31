import type { UseCase } from "../../../shared/use-case.ts";
import type { Task } from "../../domain/model/task.ts";
import type { TaskEvent } from "../../domain/model/task-event.ts";
import type { GetTaskPageQuery } from "../../queries/get-task-page/get-task-page.query.ts";

export type TaskPage = {
  task: Task;
  events: TaskEvent[];
  subtasks: Task[];
  /** The tasks above it, its parent first. */
  above: Task[];
};

/** For the person, who reads any task. Throws TaskNotFoundError. */
export interface GetTaskPagePort extends UseCase<GetTaskPageQuery, TaskPage> {}
