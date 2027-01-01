import type { UseCase } from "../../../shared/use-case.ts";
import type { Task } from "../../../task/domain/model/task.ts";
import type { AnnotateTasksQuery } from "../../queries/annotate-tasks/annotate-tasks.query.ts";

/** The same tasks in order, with `workflow` and `step` filled in. */
export interface AnnotateTasksPort
  extends UseCase<AnnotateTasksQuery, Task[]> {}
