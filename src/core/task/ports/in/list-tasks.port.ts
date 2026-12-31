import type { UseCase } from "../../../shared/use-case.ts";
import type { taskLine } from "../../domain/model/task-view.ts";
import type { ListTasksQuery } from "../../queries/list-tasks/list-tasks.query.ts";

export interface ListTasksPort
  extends UseCase<ListTasksQuery, ReturnType<typeof taskLine>[]> {}
