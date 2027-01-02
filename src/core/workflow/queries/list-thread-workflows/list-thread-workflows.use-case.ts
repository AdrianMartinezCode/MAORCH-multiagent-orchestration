import { stepTitle } from "../../../message/domain/model/thread.ts";
import type { Task } from "../../../task/domain/model/task.ts";
import type {
  TaskPlace,
  ThreadOwnerTask,
} from "../../../task/domain/model/task-place.ts";
import { runWorkflowName } from "../../../task/domain/model/workflow-title.ts";
import type { ListWorkflowTasksPort } from "../../../task/ports/in/list-workflow-tasks.port.ts";
import { ListWorkflowTasksQuery } from "../../../task/queries/list-workflow-tasks/list-workflow-tasks.query.ts";
import { placeLabel, type RunLabel } from "../../domain/model/workflow-run.ts";
import type { FindRunStepsPort } from "../../ports/in/find-run-steps.port.ts";
import type { ListThreadWorkflowsPort } from "../../ports/in/list-thread-workflows.port.ts";
import { FindRunStepsQuery } from "../find-run-steps/find-run-steps.query.ts";
import type { ListThreadWorkflowsQuery } from "./list-thread-workflows.query.ts";

type Places = {
  placesOf(tasks: readonly string[]): ReadonlyMap<string, TaskPlace>;
  ownersIn(threads: readonly string[]): ReadonlyMap<string, ThreadOwnerTask>;
};

export class ListThreadWorkflowsUseCase implements ListThreadWorkflowsPort {
  constructor(
    private readonly listWorkflowTasks: ListWorkflowTasksPort,
    private readonly findRunSteps: FindRunStepsPort,
    private readonly places: Places,
  ) {}

  execute({
    threads,
  }: ListThreadWorkflowsQuery): Map<string, RunLabel & { title?: string }> {
    const newest = new Map<string, { name: string; task: Task }>();
    for (const { task } of this.listWorkflowTasks.execute(
      new ListWorkflowTasksQuery(),
    )) {
      if (newest.has(task.thread) || !threads.includes(task.thread)) continue;
      const name = runWorkflowName(task.input);
      if (name !== undefined) newest.set(task.thread, { name, task });
    }
    // The newest task of each thread: the one the text names, or one that owns
    // a run, which need not say so in its text.
    const picked = new Map(
      [...newest].map(([thread, { task }]) => [thread, task.id]),
    );
    for (const [thread, owner] of this.places.ownersIn(threads)) {
      const named = newest.get(thread)?.task.createdAt;
      if (named === undefined || owner.createdAt >= named) {
        picked.set(thread, owner.task);
      }
    }
    const places = this.places.placesOf([...picked.values()]);
    // The text is read only for a task that is in no run.
    const steps = this.findRunSteps.execute(
      new FindRunStepsQuery(
        [...newest.values()].filter(
          ({ task }) =>
            picked.get(task.thread) === task.id && !places.has(task.id),
        ),
      ),
    );
    return new Map(
      [...picked].flatMap(([thread, id]) => {
        type Row = [string, RunLabel & { title?: string }];
        const place = places.get(id);
        if (place?.kind === "step") {
          const title = stepTitle(place.node, place.shape);
          return [[thread, { ...placeLabel(place), title }] as Row];
        }
        if (place) return [[thread, placeLabel(place)] as Row];
        const name = newest.get(thread)?.name;
        if (name === undefined) return [];
        const step = steps.get(id)?.step;
        return [[thread, { workflow: name, ...(step && { step }) }] as Row];
      }),
    );
  }
}
