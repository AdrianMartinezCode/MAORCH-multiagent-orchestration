import type { TaskPlace } from "../../../task/domain/model/task-place.ts";
import { runWorkflowName } from "../../../task/domain/model/workflow-title.ts";
import { placeLabel, type RunLabel } from "../../domain/model/workflow-run.ts";
import type { AnnotateTasksPort } from "../../ports/in/annotate-tasks.port.ts";
import type { AnnotateTasksQuery } from "./annotate-tasks.query.ts";

export class AnnotateTasksUseCase implements AnnotateTasksPort {
  constructor(
    private readonly places: {
      placesOf(tasks: readonly string[]): ReadonlyMap<string, TaskPlace>;
    },
  ) {}

  execute({ tasks }: AnnotateTasksQuery): ReadonlyMap<string, RunLabel> {
    const places = this.places.placesOf(tasks.map((task) => task.id));
    return new Map(
      tasks.flatMap(({ id, input }): [string, RunLabel][] => {
        const place = places.get(id);
        if (place) return [[id, placeLabel(place)]];
        // The text is read only for a task that is in no run.
        const workflow = runWorkflowName(input);
        return workflow === undefined ? [] : [[id, { workflow }]];
      }),
    );
  }
}
