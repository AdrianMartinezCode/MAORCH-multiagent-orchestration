// Workflow runs and their current step, derived from tasks when the page asks;
// nothing is stored (ADR 0115). A task is about a workflow when its input starts
// `Workflow: <name>`.

import { registry } from "../../../features/registry.ts";
import type { FeatureRepositories } from "../../../ports/store/store.ts";
import { Task } from "../../task/domain/model/task.ts";
import type { TaskRepository } from "../../task/ports/out/task.repository.ts";
import { loopRunStep } from "../../workflow/domain/model/loop-run.ts";
import type { Workflow } from "../../workflow/domain/model/workflow.ts";
import type {
  WorkflowListing,
  WorkflowStep,
} from "../../workflow/domain/model/workflow-listing.ts";
import {
  type KindRunStep,
  runTasks,
  stepOf,
  type WorkflowRun,
} from "../../workflow/domain/model/workflow-run.ts";
import {
  runWorkflowName,
  workflowRequest,
} from "../../workflow/domain/model/workflow-title.ts";
import type { WorkflowRepository } from "../../workflow/ports/out/workflow.repository.ts";

/**
 * Reads runs for one request. The workflow listing is read once, on the first
 * task that names a workflow, so a request with none costs nothing extra.
 */
export class RunReader {
  private listing: WorkflowListing | undefined;
  private readonly stepsByName = new Map<string, WorkflowStep[]>();
  private readonly wfByName = new Map<string, Workflow | null>();

  constructor(
    private readonly store: Partial<FeatureRepositories> & {
      tasks: TaskRepository;
    },
    private readonly workflows: Pick<
      WorkflowRepository,
      "workflows" | "workflow" | "workflowSteps"
    >,
    listing?: WorkflowListing,
  ) {
    this.listing = listing;
  }

  /** Root steps of the workflow `name`: the first in listing order; none if it is missing or broken. */
  stepsOf(name: string): WorkflowStep[] {
    const known = this.stepsByName.get(name);
    if (known) return known;
    this.listing ??= this.workflows.workflows();
    const entry = this.listing.workflows.find((w) => w.name === name);
    let steps: WorkflowStep[] = [];
    if (entry) {
      try {
        steps = this.workflows.workflowSteps(entry.dir);
      } catch {
        // A broken folder has no steps; the page shows its errors.
      }
    }
    this.stepsByName.set(name, steps);
    return steps;
  }

  /** The loaded workflow `name` (first in listing order); null if missing or broken. */
  private workflowOf(name: string): Workflow | null {
    if (this.wfByName.has(name)) return this.wfByName.get(name) ?? null;
    this.listing ??= this.workflows.workflows();
    const entry = this.listing.workflows.find((w) => w.name === name);
    let wf: Workflow | null = null;
    if (entry) {
      try {
        wf = this.workflows.workflow(entry.dir);
      } catch {
        // A broken folder has no steps.
      }
    }
    this.wfByName.set(name, wf);
    return wf;
  }

  /**
   * Where an open run of `name` is: its kind's own rule when it has one
   * (ADR 0123), else the root-file rule of `stepOf`.
   */
  private runStepOf(name: string, task: Task): KindRunStep | undefined {
    if (Task.isFinal(task.state)) return undefined;
    const wf = this.workflowOf(name);
    if (wf?.kind === "verification-loop") {
      return loopRunStep(wf, this.store.tasks.children(task.id));
    }
    const own = wf
      ? registry.workflowKinds
          .get(wf.kind)
          ?.create({ store: this.store, agentsDir: "" })
      : undefined;
    if (wf && own?.runStep) return own.runStep(wf, task);
    const steps = this.stepsOf(name);
    const step = stepOf(task, steps, this.store.tasks.children(task.id));
    return step
      ? {
          step: step.id,
          stepIndex: steps.indexOf(step) + 1,
          steps: steps.length,
        }
      : undefined;
  }

  /** The task with `workflow` and `step` filled in, or as it is when it names no workflow. */
  annotate(task: Task): Task {
    const workflow = runWorkflowName(task.input);
    if (workflow === undefined) return task;
    const at = this.runStepOf(workflow, task);
    return { ...task, workflow, ...(at && { step: at.step }) };
  }

  /** `workflow` and `step` of each thread's newest workflow task. */
  threadFields(
    threads: readonly string[],
  ): Map<string, { workflow: string; step?: string }> {
    const out = new Map<string, { workflow: string; step?: string }>();
    for (const task of this.store.tasks.workflowTasks()) {
      if (out.has(task.thread) || !threads.includes(task.thread)) continue;
      const { workflow, step } = this.annotate(task);
      if (workflow !== undefined) {
        out.set(task.thread, { workflow, ...(step && { step }) });
      }
    }
    return out;
  }

  /**
   * The runs of `name`, newest first. A run is the first task of its workflow:
   * the subtasks a lead hands out with the same `Workflow:` header are its
   * steps, not runs of their own. When the lead's own task names no workflow
   * (a request written as prose, with the workflow in its body), that task is
   * the run of the steps below it.
   */
  runs(name: string): WorkflowRun[] {
    const steps = this.stepsOf(name);
    return this.allRuns()
      .filter((r) => r.name === name)
      .map(({ task: t }) => {
        const at = this.runStepOf(name, t);
        return {
          task: t.id,
          title: workflowRequest(t.input),
          state: t.state,
          costUsd: t.costUsd,
          ...(t.budgetUsd !== undefined && { budgetUsd: t.budgetUsd }),
          ...(at && { step: at.step, stepIndex: at.stepIndex }),
          steps: at?.steps ?? steps.length,
          thread: t.thread,
          createdAt: t.createdAt,
        };
      });
  }

  /**
   * Run counts of every workflow that has one, for the list: the same runs as
   * `runs(name)` without the step of each, so the list needs no detail.
   */
  counts(): Map<string, { runs: number; running: number }> {
    const out = new Map<string, { runs: number; running: number }>();
    for (const { name, task } of this.allRuns()) {
      const c = out.get(name) ?? { runs: 0, running: 0 };
      c.runs += 1;
      if (!Task.isFinal(task.state)) c.running += 1;
      out.set(name, c);
    }
    return out;
  }

  private allRuns(): { name: string; task: Task }[] {
    return runTasks(this.store.tasks.workflowTasks(), (id) =>
      this.store.tasks.get(id),
    );
  }
}
