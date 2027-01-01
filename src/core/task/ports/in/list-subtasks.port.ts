import type { UseCase } from "../../../shared/use-case.ts";
import type { Task } from "../../domain/model/task.ts";
import type { ListSubtasksQuery } from "../../queries/list-subtasks/list-subtasks.query.ts";

/** The tasks a task created, oldest first. */
export interface ListSubtasksPort extends UseCase<ListSubtasksQuery, Task[]> {}
