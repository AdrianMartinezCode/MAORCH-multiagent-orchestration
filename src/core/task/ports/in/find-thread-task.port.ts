import type { UseCase } from "../../../shared/use-case.ts";
import type { Task } from "../../domain/model/task.ts";
import type { FindThreadTaskQuery } from "../../queries/find-thread-task/find-thread-task.query.ts";

/** The task whose thread this is; null for any other thread. */
export interface FindThreadTaskPort
  extends UseCase<FindThreadTaskQuery, Task | null> {}
