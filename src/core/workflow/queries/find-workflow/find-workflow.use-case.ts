import type { Task } from "../../../task/domain/model/task.ts";
import { WorkflowNotFoundError } from "../../domain/errors/workflow-not-found.error.ts";
import {
  loopFiles,
  loopSettings,
} from "../../domain/model/kinds/verification-loop.ts";
import {
  loopRun,
  type VerificationLoopView,
} from "../../domain/model/loop-run.ts";
import type { Workflow } from "../../domain/model/workflow.ts";
import type { WorkflowListing } from "../../domain/model/workflow-listing.ts";
import { runTasks, type WorkflowRun } from "../../domain/model/workflow-run.ts";
import { workflowRequest } from "../../domain/model/workflow-title.ts";
import type { FindRunStepsPort } from "../../ports/in/find-run-steps.port.ts";
import type {
  FindWorkflowPort,
  WorkflowDetail,
} from "../../ports/in/find-workflow.port.ts";
import type { WorkflowRepository } from "../../ports/out/workflow.repository.ts";
import type { WorkflowKindReaders } from "../../ports/out/workflow-kind.reader.ts";
import { FindRunStepsQuery } from "../find-run-steps/find-run-steps.query.ts";
import type { FindWorkflowQuery } from "./find-workflow.query.ts";

export class FindWorkflowUseCase implements FindWorkflowPort {
  constructor(
    private readonly tasks: {
      workflowTasks(): Task[];
      get(id: string): Task | null;
      children(id: string): Task[];
    },
    private readonly workflows: Pick<
      WorkflowRepository,
      "workflows" | "workflow" | "workflowSteps"
    >,
    private readonly kinds: WorkflowKindReaders,
    private readonly findRunSteps: FindRunStepsPort,
  ) {}

  execute({ name }: FindWorkflowQuery): WorkflowDetail {
    const listing = this.workflows.workflows();
    const entry = listing.workflows.find((w) => w.name === name);
    if (!entry) throw new WorkflowNotFoundError(name);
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
    if (errors.length > 0) return detail;
    const workflow = this.workflows.workflow(entry.dir);
    detail.body = workflow.body;
    detail.steps = this.workflows.workflowSteps(entry.dir);
    const extra = this.kindView(workflow, detail.runs);
    if (extra !== undefined) detail.kindView = extra;
    return detail;
  }

  /** The runs of `name`, newest first. */
  private runs(
    name: string,
    dir: string,
    listing: WorkflowListing,
  ): WorkflowRun[] {
    const runs = runTasks(this.tasks.workflowTasks(), (id) =>
      this.tasks.get(id),
    ).filter((r) => r.name === name);
    const at = this.findRunSteps.execute(new FindRunStepsQuery(runs, listing));
    let count = 0;
    try {
      count = this.workflows.workflowSteps(dir).length;
    } catch {
      // A broken folder has no steps; the page shows its errors.
    }
    return runs.map(({ task: t }) => {
      const step = at.get(t.id);
      return {
        task: t.id,
        title: workflowRequest(t.input),
        state: t.state,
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
        loopRun(r, this.tasks.children(r.task), files, settings),
      ),
    };
    return view;
  }
}
