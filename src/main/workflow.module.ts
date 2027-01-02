// The workflow's queries (ADR 0206), built by hand over one store.

import type { AgentUseCases } from "../core/engine/entity-use-cases.ts";
import type { TaskRepository } from "../core/task/ports/out/task.repository.ts";
import { ListWorkflowTasksUseCase } from "../core/task/queries/list-workflow-tasks/list-workflow-tasks.use-case.ts";
import { AnnotateTasksUseCase } from "../core/workflow/queries/annotate-tasks/annotate-tasks.use-case.ts";
import { FindWorkflowUseCase } from "../core/workflow/queries/find-workflow/find-workflow.use-case.ts";
import { ListThreadWorkflowsUseCase } from "../core/workflow/queries/list-thread-workflows/list-thread-workflows.use-case.ts";
import { ListWorkflowsUseCase } from "../core/workflow/queries/list-workflows/list-workflows.use-case.ts";
import type { FeatureWorkflowViews } from "../features/feature-deps.ts";
import type { FeatureRepositories } from "../features/types.ts";

export function workflowModule({
  store: { tasks, taskPlaces, shapeRuns },
  agents: { listListings, loadTeams },
}: {
  store: { tasks: TaskRepository } & Pick<
    FeatureRepositories,
    "taskPlaces" | "shapeRuns"
  >;
  agents: Pick<AgentUseCases, "listListings" | "loadTeams">;
}): FeatureWorkflowViews {
  const listWorkflowTasks = new ListWorkflowTasksUseCase(tasks);
  const reads = [
    listWorkflowTasks,
    listListings,
    loadTeams,
    taskPlaces,
    shapeRuns,
  ] as const;
  return {
    annotateTasks: new AnnotateTasksUseCase(taskPlaces),
    listThreadWorkflows: new ListThreadWorkflowsUseCase(
      listWorkflowTasks,
      taskPlaces,
    ),
    listWorkflows: new ListWorkflowsUseCase(...reads),
    findWorkflow: new FindWorkflowUseCase(...reads),
  };
}
