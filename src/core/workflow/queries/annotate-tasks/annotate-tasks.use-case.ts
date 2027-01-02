import { runWorkflowName } from "../../../task/domain/model/workflow-title.ts";
import type { RunLabel } from "../../domain/model/workflow-run.ts";
import type { AnnotateTasksPort } from "../../ports/in/annotate-tasks.port.ts";
import type { FindRunStepsPort } from "../../ports/in/find-run-steps.port.ts";
import { FindRunStepsQuery } from "../find-run-steps/find-run-steps.query.ts";
import type { AnnotateTasksQuery } from "./annotate-tasks.query.ts";

export class AnnotateTasksUseCase implements AnnotateTasksPort {
  constructor(private readonly findRunSteps: FindRunStepsPort) {}

  execute({ tasks }: AnnotateTasksQuery): ReadonlyMap<string, RunLabel> {
    const runs = tasks.flatMap((task) => {
      const name = runWorkflowName(task.input);
      return name === undefined ? [] : [{ name, task }];
    });
    const steps = this.findRunSteps.execute(new FindRunStepsQuery(runs));
    return new Map(
      runs.map(({ name, task }) => {
        const at = steps.get(task.id);
        return [task.id, { workflow: name, ...(at && { step: at.step }) }];
      }),
    );
  }
}
