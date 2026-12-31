import type { UseCase } from "../../../shared/use-case.ts";
import type { taskLine } from "../../domain/model/task-view.ts";
import type { ListSubtasksQuery } from "../../queries/list-subtasks/list-subtasks.query.ts";

/** The tasks a task created, oldest first. */
export interface ListSubtasksPort
  extends UseCase<ListSubtasksQuery, ReturnType<typeof taskLine>[]> {}
