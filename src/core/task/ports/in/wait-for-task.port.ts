import type { UseCase } from "../../../shared/use-case.ts";
import type { Task } from "../../domain/model/task.ts";
import type { WaitForTaskQuery } from "../../queries/wait-for-task/wait-for-task.query.ts";

/** Throws TaskNotFoundError. */
export interface WaitForTaskPort
  extends UseCase<WaitForTaskQuery, Promise<Task>> {}
