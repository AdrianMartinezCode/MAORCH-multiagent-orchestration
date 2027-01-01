import { Task } from "../../../task/domain/model/task.ts";
import type { ListWorkflowTasksPort } from "../../../task/ports/in/list-workflow-tasks.port.ts";
import { ListWorkflowTasksQuery } from "../../../task/queries/list-workflow-tasks/list-workflow-tasks.query.ts";
import { runTasks } from "../../domain/model/workflow-run.ts";
import type {
  ListWorkflowsPort,
  WorkflowsWithRuns,
} from "../../ports/in/list-workflows.port.ts";
import type { WorkflowRepository } from "../../ports/out/workflow.repository.ts";
import type { ListWorkflowsQuery } from "./list-workflows.query.ts";

export class ListWorkflowsUseCase implements ListWorkflowsPort {
  constructor(
    private readonly listWorkflowTasks: ListWorkflowTasksPort,
    private readonly workflows: Pick<WorkflowRepository, "workflows">,
  ) {}

  execute(_query: ListWorkflowsQuery): WorkflowsWithRuns {
    const listing = this.workflows.workflows();
    const counts = new Map<string, { runs: number; running: number }>();
    for (const { name, task } of runTasks(
      this.listWorkflowTasks.execute(new ListWorkflowTasksQuery()),
    )) {
      const c = counts.get(name) ?? { runs: 0, running: 0 };
      c.runs += 1;
      if (!Task.isFinal(task.state)) c.running += 1;
      counts.set(name, c);
    }
    return {
      ...listing,
      workflows: listing.workflows.map((w) => ({
        ...w,
        ...(counts.get(w.name) ?? { runs: 0, running: 0 }),
      })),
    };
  }
}
