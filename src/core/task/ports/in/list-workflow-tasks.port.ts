import type { UseCase } from "../../../shared/use-case.ts";
import type { Task } from "../../domain/model/task.ts";
import type { ListWorkflowTasksQuery } from "../../queries/list-workflow-tasks/list-workflow-tasks.query.ts";

/** A task that names a workflow, with the task that created it. */
export type WorkflowTask = { task: Task; parent: Task | null };

/** Every task whose input names a workflow, newest first. */
export interface ListWorkflowTasksPort
  extends UseCase<ListWorkflowTasksQuery, WorkflowTask[]> {}
