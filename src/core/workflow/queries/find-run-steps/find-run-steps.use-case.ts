import { AgentConfigError } from "../../../shared/agent-config.error.ts";
import { Task } from "../../../task/domain/model/task.ts";
import type { ListSubtasksPort } from "../../../task/ports/in/list-subtasks.port.ts";
import { ListSubtasksQuery } from "../../../task/queries/list-subtasks/list-subtasks.query.ts";
import { loopRunStep } from "../../domain/model/loop-run.ts";
import type { Workflow } from "../../domain/model/workflow.ts";
import type {
  WorkflowListing,
  WorkflowStep,
} from "../../domain/model/workflow-listing.ts";
import { type KindRunStep, stepOf } from "../../domain/model/workflow-run.ts";
import type { FindRunStepsPort } from "../../ports/in/find-run-steps.port.ts";
import type { WorkflowRepository } from "../../ports/out/workflow.repository.ts";
import type { WorkflowKindReaders } from "../../ports/out/workflow-kind.reader.ts";
import type { FindRunStepsQuery } from "./find-run-steps.query.ts";

/** A workflow as this query reads it; a missing or broken one has neither. */
type Loaded = { workflow: Workflow | null; steps: () => WorkflowStep[] };

export class FindRunStepsUseCase implements FindRunStepsPort {
  constructor(
    private readonly listSubtasks: ListSubtasksPort,
    private readonly workflows: Pick<
      WorkflowRepository,
      "workflows" | "workflow" | "workflowSteps"
    >,
    private readonly kinds: WorkflowKindReaders,
  ) {}

  execute({
    runs,
    listing,
  }: FindRunStepsQuery): ReadonlyMap<string, KindRunStep> {
    const out = new Map<string, KindRunStep>();
    const open = runs.filter((r) => !Task.isFinal(r.task.state));
    if (open.length === 0) return out;
    const read = listing ?? this.workflows.workflows();
    const loaded = new Map<string, Loaded>();
    for (const { name, task } of open) {
      let found = loaded.get(name);
      if (!found) {
        found = this.load(name, read);
        loaded.set(name, found);
      }
      const at = this.stepAt(task, found);
      if (at) out.set(task.id, at);
    }
    return out;
  }

  /** The first workflow `name` in listing order; its steps are read when first asked. */
  private load(name: string, listing: WorkflowListing): Loaded {
    const entry = listing.workflows.find((w) => w.name === name);
    let workflow: Workflow | null = null;
    let steps: WorkflowStep[] | undefined;
    if (entry) {
      try {
        workflow = this.workflows.workflow(entry.dir);
      } catch (err) {
        if (!(err instanceof AgentConfigError)) throw err;
        // A broken folder has no steps.
      }
    }
    return {
      workflow,
      steps: () => {
        if (steps) return steps;
        steps = [];
        if (entry) {
          try {
            steps = this.workflows.workflowSteps(entry.dir);
          } catch (err) {
            if (!(err instanceof AgentConfigError)) throw err;
            // A broken folder has no steps; the page shows its errors.
          }
        }
        return steps;
      },
    };
  }

  /**
   * Where an open run is: its kind's own rule when it has one (ADR 0123), else
   * the root-file rule of `stepOf`.
   */
  private stepAt(
    task: Task,
    { workflow, steps }: Loaded,
  ): KindRunStep | undefined {
    if (workflow?.kind === "verification-loop") {
      return loopRunStep(workflow, this.children(task.id));
    }
    if (workflow) {
      const own = this.kinds(workflow.kind);
      if (own?.runStep) return own.runStep(workflow, task);
    }
    const all = steps();
    const step = stepOf(task, all, this.children(task.id));
    return step
      ? { step: step.id, stepIndex: all.indexOf(step) + 1, steps: all.length }
      : undefined;
  }

  private children(taskId: string): Task[] {
    return this.listSubtasks.execute(new ListSubtasksQuery(taskId));
  }
}
