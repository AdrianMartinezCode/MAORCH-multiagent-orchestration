import type { Task } from "../../../task/domain/model/task.ts";
import { runWorkflowName } from "../../domain/model/workflow-title.ts";
import type { AnnotateTasksPort } from "../../ports/in/annotate-tasks.port.ts";
import type { FindRunStepsPort } from "../../ports/in/find-run-steps.port.ts";
import { FindRunStepsQuery } from "../find-run-steps/find-run-steps.query.ts";
import type { AnnotateTasksQuery } from "./annotate-tasks.query.ts";

export class AnnotateTasksUseCase implements AnnotateTasksPort {
  constructor(private readonly findRunSteps: FindRunStepsPort) {}

  execute({ tasks }: AnnotateTasksQuery): Task[] {
    const runs = tasks.flatMap((task) => {
      const name = runWorkflowName(task.input);
      return name === undefined ? [] : [{ name, task }];
    });
    const steps = this.findRunSteps.execute(new FindRunStepsQuery(runs));
    return tasks.map((task) => {
      const workflow = runWorkflowName(task.input);
      if (workflow === undefined) return task;
      const at = steps.get(task.id);
      return { ...task, workflow, ...(at && { step: at.step }) };
    });
  }
}
