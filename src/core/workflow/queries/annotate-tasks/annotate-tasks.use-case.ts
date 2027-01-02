import type { TaskPlace } from "../../../task/domain/model/task-place.ts";
import { runWorkflowName } from "../../../task/domain/model/workflow-title.ts";
import { placeLabel, type RunLabel } from "../../domain/model/workflow-run.ts";
import type { AnnotateTasksPort } from "../../ports/in/annotate-tasks.port.ts";
import type { FindRunStepsPort } from "../../ports/in/find-run-steps.port.ts";
import { FindRunStepsQuery } from "../find-run-steps/find-run-steps.query.ts";
import type { AnnotateTasksQuery } from "./annotate-tasks.query.ts";

type Places = {
  placesOf(tasks: readonly string[]): ReadonlyMap<string, TaskPlace>;
};

export class AnnotateTasksUseCase implements AnnotateTasksPort {
  constructor(
    private readonly findRunSteps: FindRunStepsPort,
    private readonly places: Places,
  ) {}

  execute({ tasks }: AnnotateTasksQuery): ReadonlyMap<string, RunLabel> {
    const places = this.places.placesOf(tasks.map((task) => task.id));
    // The text is read only for a task that is in no run.
    const named = tasks.flatMap((task) => {
      if (places.has(task.id)) return [];
      const name = runWorkflowName(task.input);
      return name === undefined ? [] : [{ name, task }];
    });
    const steps = this.findRunSteps.execute(new FindRunStepsQuery(named));
    const names = new Map(named.map(({ name, task }) => [task.id, name]));
    return new Map(
      tasks.flatMap(({ id }): [string, RunLabel][] => {
        const place = places.get(id);
        if (place) return [[id, placeLabel(place)]];
        const workflow = names.get(id);
        if (workflow === undefined) return [];
        const step = steps.get(id)?.step;
        return [[id, { workflow, ...(step !== undefined && { step }) }]];
      }),
    );
  }
}
