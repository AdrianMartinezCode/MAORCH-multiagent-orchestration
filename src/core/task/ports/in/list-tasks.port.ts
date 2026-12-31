import type { UseCase } from "../../../shared/use-case.ts";
import type { Task } from "../../domain/model/task.ts";
import type { ListTasksQuery } from "../../queries/list-tasks/list-tasks.query.ts";

export interface ListTasksPort extends UseCase<ListTasksQuery, Task[]> {}
