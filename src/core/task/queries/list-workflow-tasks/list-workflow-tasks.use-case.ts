import type {
  ListWorkflowTasksPort,
  WorkflowTask,
} from "../../ports/in/list-workflow-tasks.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { ListWorkflowTasksQuery } from "./list-workflow-tasks.query.ts";

/** Every task whose input names a workflow, newest first, with its parent. */
export class ListWorkflowTasksUseCase implements ListWorkflowTasksPort {
  constructor(
    private readonly tasks: Pick<TaskRepository, "workflowTasks" | "get">,
  ) {}

  execute(_query: ListWorkflowTasksQuery): WorkflowTask[] {
    return this.tasks.workflowTasks().map((task) => ({
      task,
      parent:
        task.parentTaskId === undefined
          ? null
          : this.tasks.get(task.parentTaskId),
    }));
  }
}
