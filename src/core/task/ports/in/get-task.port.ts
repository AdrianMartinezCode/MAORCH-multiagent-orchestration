import type { UseCase } from "../../../shared/use-case.ts";
import type { Task } from "../../domain/model/task.ts";
import type { TaskEvent } from "../../domain/model/task-event.ts";
import type { GetTaskQuery } from "../../queries/get-task/get-task.query.ts";

/** Throws TaskNotFoundError unless the caller created the task or one above it. */
export interface GetTaskPort
  extends UseCase<GetTaskQuery, { task: Task; events: TaskEvent[] }> {}
