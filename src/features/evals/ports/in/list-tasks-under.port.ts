import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { Task } from "../../../../core/task/domain/model/task.ts";
import type { ListTasksUnderQuery } from "../../queries/list-tasks-under/list-tasks-under.query.ts";

/**
 * The tasks under one at every level, without those of judges and labellers:
 * what ran under one of theirs is not listed either.
 */
export interface ListTasksUnderPort
  extends UseCase<ListTasksUnderQuery, Task[]> {}
