import { AgentConfigError } from "../../../shared/agent-config.error.ts";
import type { TaskPlace } from "../../../task/domain/model/task-place.ts";
import { workflowRequest } from "../../../task/domain/model/workflow-title.ts";
import type { ListSubtasksPort } from "../../../task/ports/in/list-subtasks.port.ts";
import type { ListWorkflowTasksPort } from "../../../task/ports/in/list-workflow-tasks.port.ts";
import { ListSubtasksQuery } from "../../../task/queries/list-subtasks/list-subtasks.query.ts";
import { ListWorkflowTasksQuery } from "../../../task/queries/list-workflow-tasks/list-workflow-tasks.query.ts";
import { WorkflowNotFoundError } from "../../domain/errors/workflow-not-found.error.ts";
import {
  loopFiles,
  loopSettings,
} from "../../domain/model/kinds/verification-loop.ts";
import {
  loopRun,
  type VerificationLoopView,
} from "../../domain/model/loop-run.ts";
import { shapeEntry } from "../../domain/model/shape-runs.ts";
import type { Workflow } from "../../domain/model/workflow.ts";
import type { WorkflowListing } from "../../domain/model/workflow-listing.ts";
import { textRuns, type WorkflowRun } from "../../domain/model/workflow-run.ts";
import type { FindRunStepsPort } from "../../ports/in/find-run-steps.port.ts";
import type {
  FindWorkflowPort,
  WorkflowDetail,
} from "../../ports/in/find-workflow.port.ts";
import type { ShapeRunsReader } from "../../ports/out/shape-runs.reader.ts";
import type { WorkflowRepository } from "../../ports/out/workflow.repository.ts";
import type { WorkflowKindReaders } from "../../ports/out/workflow-kind.reader.ts";
import { FindRunStepsQuery } from "../find-run-steps/find-run-steps.query.ts";
import type { FindWorkflowQuery } from "./find-workflow.query.ts";

export class FindWorkflowUseCase implements FindWorkflowPort {
  constructor(
    private readonly listWorkflowTasks: ListWorkflowTasksPort,
    private readonly listSubtasks: ListSubtasksPort,
    private readonly workflows: Pick<
      WorkflowRepository,
      "workflows" | "workflow" | "workflowSteps"
    >,
    private readonly kinds: WorkflowKindReaders,
    private readonly findRunSteps: FindRunStepsPort,
    private readonly places: {
      placesOf(tasks: readonly string[]): ReadonlyMap<string, TaskPlace>;
    },
    private readonly shapeRuns: Pick<ShapeRunsReader, "shape">,
  ) {}

  execute({ name }: FindWorkflowQuery): WorkflowDetail {
    const listing = this.workflows.workflows();
    const entry = listing.workflows.find((w) => w.name === name);
    const shape = this.shapeRuns.shape(name);
    if (!entry) {
      if (!shape) throw new WorkflowNotFoundError(name);
      return {
        entry: shapeEntry(shape.summary),
        errors: [],
        body: "",
        steps: shape.steps,
        runs: shape.runs,
      };
    }
    const errors = listing.errors
      .filter((e) => e.dir === entry.dir)
      .map((e) => e.message);
    const detail: WorkflowDetail = {
      entry,
      errors,
      body: "",
      steps: [],
      runs: this.runs(name, entry.dir, listing),
    };
    // The folder's own panels are told of the folder's runs alone.
    const own = detail.runs;
    // Beside a folder of its name, a shape adds its runs.
    if (shape) {
      detail.runs = [...own, ...shape.runs].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
    }
    if (errors.length > 0) return detail;
    const workflow = this.workflows.workflow(entry.dir);
    detail.body = workflow.body;
    detail.steps = this.workflows.workflowSteps(entry.dir);
    const extra = this.kindView(workflow, own);
    if (extra !== undefined) detail.kindView = extra;
    return detail;
  }

  /** The runs of `name`, newest first. */
  private runs(
    name: string,
    dir: string,
    listing: WorkflowListing,
  ): WorkflowRun[] {
    const runs = textRuns(
      this.listWorkflowTasks.execute(new ListWorkflowTasksQuery()),
      this.places,
    ).filter((r) => r.name === name);
    const at = this.findRunSteps.execute(new FindRunStepsQuery(runs, listing));
    let count = 0;
    try {
      count = this.workflows.workflowSteps(dir).length;
    } catch (err) {
      if (!(err instanceof AgentConfigError)) throw err;
      // A broken folder has no steps; the page shows its errors.
    }
    return runs.map(({ task: t }) => {
      const step = at.get(t.id);
      return {
        task: t.id,
        title: workflowRequest(t.input),
        state: t.state,
        requestedBy: t.requestedBy,
        costUsd: t.costUsd,
        ...(t.budgetUsd !== undefined && { budgetUsd: t.budgetUsd }),
        ...(step && { step: step.step, stepIndex: step.stepIndex }),
        steps: step?.steps ?? count,
        thread: t.thread,
        createdAt: t.createdAt,
      };
    });
  }

  private kindView(workflow: Workflow, runs: WorkflowRun[]): unknown {
    if (workflow.kind !== "verification-loop") {
      return this.kinds(workflow.kind)?.view?.(workflow, runs);
    }
    const settings = loopSettings(workflow);
    const files = loopFiles(workflow);
    const view: VerificationLoopView = {
      settings,
      ...files,
      runs: runs.map((r) =>
        loopRun(
          r,
          this.listSubtasks.execute(new ListSubtasksQuery(r.task)),
          files,
          settings,
        ),
      ),
    };
    return view;
  }
}
