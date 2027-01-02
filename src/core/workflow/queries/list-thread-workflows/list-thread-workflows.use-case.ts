import type { Task } from "../../../task/domain/model/task.ts";
import { runWorkflowName } from "../../../task/domain/model/workflow-title.ts";
import type { ListWorkflowTasksPort } from "../../../task/ports/in/list-workflow-tasks.port.ts";
import { ListWorkflowTasksQuery } from "../../../task/queries/list-workflow-tasks/list-workflow-tasks.query.ts";
import type { FindRunStepsPort } from "../../ports/in/find-run-steps.port.ts";
import type { ListThreadWorkflowsPort } from "../../ports/in/list-thread-workflows.port.ts";
import { FindRunStepsQuery } from "../find-run-steps/find-run-steps.query.ts";
import type { ListThreadWorkflowsQuery } from "./list-thread-workflows.query.ts";

export class ListThreadWorkflowsUseCase implements ListThreadWorkflowsPort {
  constructor(
    private readonly listWorkflowTasks: ListWorkflowTasksPort,
    private readonly findRunSteps: FindRunStepsPort,
  ) {}

  execute({
    threads,
  }: ListThreadWorkflowsQuery): Map<
    string,
    { workflow: string; step?: string }
  > {
    const newest = new Map<string, { name: string; task: Task }>();
    for (const { task } of this.listWorkflowTasks.execute(
      new ListWorkflowTasksQuery(),
    )) {
      if (newest.has(task.thread) || !threads.includes(task.thread)) continue;
      const name = runWorkflowName(task.input);
      if (name !== undefined) newest.set(task.thread, { name, task });
    }
    const steps = this.findRunSteps.execute(
      new FindRunStepsQuery([...newest.values()]),
    );
    return new Map(
      [...newest].map(([thread, { name, task }]) => {
        const step = steps.get(task.id)?.step;
        return [thread, { workflow: name, ...(step && { step }) }];
      }),
    );
  }
}
