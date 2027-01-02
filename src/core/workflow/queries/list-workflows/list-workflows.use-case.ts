import type { ListAgentListingsPort } from "../../../agent/ports/in/list-agent-listings.port.ts";
import type { LoadTeamsPort } from "../../../agent/ports/in/load-teams.port.ts";
import { ListAgentListingsQuery } from "../../../agent/queries/list-agent-listings/list-agent-listings.query.ts";
import { LoadTeamsQuery } from "../../../agent/queries/load-teams/load-teams.query.ts";
import { Task } from "../../../task/domain/model/task.ts";
import type { TaskPlace } from "../../../task/domain/model/task-place.ts";
import type { ListWorkflowTasksPort } from "../../../task/ports/in/list-workflow-tasks.port.ts";
import { ListWorkflowTasksQuery } from "../../../task/queries/list-workflow-tasks/list-workflow-tasks.query.ts";
import { attachments } from "../../domain/model/recommended-shapes.ts";
import { entryOf } from "../../domain/model/workflow-listing.ts";
import { textRuns } from "../../domain/model/workflow-run.ts";
import type {
  ListWorkflowsPort,
  WorkflowsWithRuns,
} from "../../ports/in/list-workflows.port.ts";
import type { ShapeRunsReader } from "../../ports/out/shape-runs.reader.ts";
import type { ListWorkflowsQuery } from "./list-workflows.query.ts";

export class ListWorkflowsUseCase implements ListWorkflowsPort {
  constructor(
    private readonly listWorkflowTasks: ListWorkflowTasksPort,
    private readonly listListings: ListAgentListingsPort,
    private readonly loadTeams: LoadTeamsPort,
    private readonly places: {
      placesOf(tasks: readonly string[]): ReadonlyMap<string, TaskPlace>;
    },
    private readonly shapeRuns: Pick<ShapeRunsReader, "shapes" | "names">,
  ) {}

  execute(_query: ListWorkflowsQuery): WorkflowsWithRuns {
    const { attached, unresolved } = attachments(
      this.listListings.execute(new ListAgentListingsQuery()),
      this.loadTeams.execute(new LoadTeamsQuery()).teams,
      this.shapeRuns.names(),
    );
    const shapes = new Map(this.shapeRuns.shapes().map((s) => [s.name, s]));
    const old = textRuns(
      this.listWorkflowTasks.execute(new ListWorkflowTasksQuery()),
      this.places,
    );
    const names = new Set([...shapes.keys(), ...old.map((run) => run.name)]);
    return {
      workflows: [...names].sort().map((name) => {
        const shape = shapes.get(name) ?? null;
        const runs = old.filter((run) => run.name === name);
        const open = runs.filter(({ task }) => !Task.isFinal(task.state));
        const by = attached.filter((a) => a.name === name).map((a) => a.by);
        return {
          ...entryOf(name, shape, by),
          runs: runs.length + (shape?.runs ?? 0),
          running: open.length + (shape?.running ?? 0),
        };
      }),
      unresolved,
    };
  }
}
