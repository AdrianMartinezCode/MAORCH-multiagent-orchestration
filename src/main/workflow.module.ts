// The workflow's queries (ADR 0206), built by hand over one store. A kind
// another feature adds is looked up in the registry on each call.

import type { ListSubtasksPort } from "../core/task/ports/in/list-subtasks.port.ts";
import type { TaskRepository } from "../core/task/ports/out/task.repository.ts";
import { ListWorkflowTasksUseCase } from "../core/task/queries/list-workflow-tasks/list-workflow-tasks.use-case.ts";
import type { WorkflowRepository } from "../core/workflow/ports/out/workflow.repository.ts";
import type { WorkflowKindReaders } from "../core/workflow/ports/out/workflow-kind.reader.ts";
import { AnnotateTasksUseCase } from "../core/workflow/queries/annotate-tasks/annotate-tasks.use-case.ts";
import { FindRunStepsUseCase } from "../core/workflow/queries/find-run-steps/find-run-steps.use-case.ts";
import { FindWorkflowUseCase } from "../core/workflow/queries/find-workflow/find-workflow.use-case.ts";
import { ListThreadWorkflowsUseCase } from "../core/workflow/queries/list-thread-workflows/list-thread-workflows.use-case.ts";
import { ListWorkflowsUseCase } from "../core/workflow/queries/list-workflows/list-workflows.use-case.ts";
import type { FeatureWorkflowViews } from "../features/feature-deps.ts";
import { registry } from "../features/registry.ts";
import type { FeatureRepositories } from "../features/types.ts";

export function workflowModule({
  store,
  workflows,
  agentsDir,
  listSubtasks,
}: {
  store: { tasks: TaskRepository } & Partial<FeatureRepositories>;
  agentsDir: string;
  workflows: WorkflowRepository;
  listSubtasks: ListSubtasksPort;
}): FeatureWorkflowViews {
  const kinds: WorkflowKindReaders = (kind) =>
    registry.workflowKinds
      .get(kind)
      ?.create({ tasks: store.tasks, repositories: store, agentsDir });
  const listWorkflowTasks = new ListWorkflowTasksUseCase(store.tasks);
  const findRunSteps = new FindRunStepsUseCase(listSubtasks, workflows, kinds);
  // Without the feature there are no runs, and every task is told by its text.
  const places = store.taskPlaces ?? {
    placesOf: () => new Map(),
    ownersIn: () => new Map(),
  };
  const shapeRuns = store.shapeRuns ?? {
    shapes: () => [],
    shape: () => null,
    names: () => [],
  };
  return {
    annotateTasks: new AnnotateTasksUseCase(findRunSteps, places),
    listThreadWorkflows: new ListThreadWorkflowsUseCase(
      listWorkflowTasks,
      findRunSteps,
      places,
    ),
    listWorkflows: new ListWorkflowsUseCase(
      listWorkflowTasks,
      workflows,
      places,
      shapeRuns,
    ),
    findWorkflow: new FindWorkflowUseCase(
      listWorkflowTasks,
      listSubtasks,
      workflows,
      kinds,
      findRunSteps,
      places,
      shapeRuns,
    ),
  };
}
