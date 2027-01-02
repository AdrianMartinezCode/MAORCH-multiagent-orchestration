import { Task } from "../../../task/domain/model/task.ts";
import type { TaskPlace } from "../../../task/domain/model/task-place.ts";
import type { ListWorkflowTasksPort } from "../../../task/ports/in/list-workflow-tasks.port.ts";
import { ListWorkflowTasksQuery } from "../../../task/queries/list-workflow-tasks/list-workflow-tasks.query.ts";
import { shapeEntry } from "../../domain/model/shape-runs.ts";
import { textRuns } from "../../domain/model/workflow-run.ts";
import type {
  ListWorkflowsPort,
  WorkflowsWithRuns,
} from "../../ports/in/list-workflows.port.ts";
import type { ShapeRunsReader } from "../../ports/out/shape-runs.reader.ts";
import type { WorkflowRepository } from "../../ports/out/workflow.repository.ts";
import type { ListWorkflowsQuery } from "./list-workflows.query.ts";

type Places = {
  placesOf(tasks: readonly string[]): ReadonlyMap<string, TaskPlace>;
};

export class ListWorkflowsUseCase implements ListWorkflowsPort {
  constructor(
    private readonly listWorkflowTasks: ListWorkflowTasksPort,
    private readonly workflows: Pick<WorkflowRepository, "workflows">,
    private readonly places: Places,
    private readonly shapeRuns: Pick<ShapeRunsReader, "shapes" | "names">,
  ) {}

  execute(_query: ListWorkflowsQuery): WorkflowsWithRuns {
    const listing = this.workflows.workflows();
    const counts = new Map<string, { runs: number; running: number }>();
    const count = (name: string, runs: number, running: number) => {
      const c = counts.get(name) ?? { runs: 0, running: 0 };
      counts.set(name, {
        runs: c.runs + runs,
        running: c.running + running,
      });
    };
    for (const { name, task } of textRuns(
      this.listWorkflowTasks.execute(new ListWorkflowTasksQuery()),
      this.places,
    )) {
      count(name, 1, Task.isFinal(task.state) ? 0 : 1);
    }
    const shapes = this.shapeRuns.shapes();
    for (const s of shapes) count(s.name, s.runs, s.running);
    const folders = new Set(listing.workflows.map((w) => w.name));
    return {
      ...listing,
      unresolved: this.unknownNames(listing.unresolved),
      workflows: [
        ...listing.workflows,
        ...shapes.filter((s) => !folders.has(s.name)).map(shapeEntry),
      ].map((w) => ({
        ...w,
        ...(counts.get(w.name) ?? { runs: 0, running: 0 }),
      })),
    };
  }

  /** The names without a folder that no shape has either. */
  private unknownNames(
    unresolved: WorkflowsWithRuns["unresolved"],
  ): WorkflowsWithRuns["unresolved"] {
    if (unresolved.length === 0) return unresolved;
    const shapes = new Set(this.shapeRuns.names());
    // A plugin's agent may write its own plugin's shape with the prefix.
    return unresolved.filter(
      ({ name }) =>
        !shapes.has(name) && !shapes.has(name.slice(name.indexOf(".") + 1)),
    );
  }
}
