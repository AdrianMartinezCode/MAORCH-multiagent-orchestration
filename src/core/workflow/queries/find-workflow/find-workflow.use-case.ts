import type { ListAgentListingsPort } from "../../../agent/ports/in/list-agent-listings.port.ts";
import type { LoadTeamsPort } from "../../../agent/ports/in/load-teams.port.ts";
import { ListAgentListingsQuery } from "../../../agent/queries/list-agent-listings/list-agent-listings.query.ts";
import { LoadTeamsQuery } from "../../../agent/queries/load-teams/load-teams.query.ts";
import type { TaskPlace } from "../../../task/domain/model/task-place.ts";
import type { ListWorkflowTasksPort } from "../../../task/ports/in/list-workflow-tasks.port.ts";
import { ListWorkflowTasksQuery } from "../../../task/queries/list-workflow-tasks/list-workflow-tasks.query.ts";
import { WorkflowNotFoundError } from "../../domain/errors/workflow-not-found.error.ts";
import { attachments } from "../../domain/model/recommended-shapes.ts";
import { entryOf } from "../../domain/model/workflow-listing.ts";
import { oldRun, textRuns } from "../../domain/model/workflow-run.ts";
import type {
  FindWorkflowPort,
  WorkflowDetail,
} from "../../ports/in/find-workflow.port.ts";
import type { ShapeRunsReader } from "../../ports/out/shape-runs.reader.ts";
import type { FindWorkflowQuery } from "./find-workflow.query.ts";

export class FindWorkflowUseCase implements FindWorkflowPort {
  constructor(
    private readonly listWorkflowTasks: ListWorkflowTasksPort,
    private readonly listListings: ListAgentListingsPort,
    private readonly loadTeams: LoadTeamsPort,
    private readonly places: {
      placesOf(tasks: readonly string[]): ReadonlyMap<string, TaskPlace>;
    },
    private readonly shapeRuns: Pick<ShapeRunsReader, "shape" | "names">,
  ) {}

  execute({ name }: FindWorkflowQuery): WorkflowDetail {
    const shape = this.shapeRuns.shape(name);
    const old = textRuns(
      this.listWorkflowTasks.execute(new ListWorkflowTasksQuery()),
      this.places,
    ).filter((run) => run.name === name);
    if (!shape && old.length === 0) throw new WorkflowNotFoundError(name);
    const { attached } = attachments(
      this.listListings.execute(new ListAgentListingsQuery()),
      this.loadTeams.execute(new LoadTeamsQuery()).teams,
      this.shapeRuns.names(),
    );
    const by = attached.filter((a) => a.name === name).map((a) => a.by);
    return {
      entry: entryOf(name, shape?.summary ?? null, by),
      steps: shape?.steps ?? [],
      runs: [
        ...old.map(({ task }) => oldRun(task)),
        ...(shape?.runs ?? []),
      ].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    };
  }
}
