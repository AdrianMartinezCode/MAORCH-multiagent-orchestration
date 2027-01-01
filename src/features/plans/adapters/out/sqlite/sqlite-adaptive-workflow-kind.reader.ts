// What the adaptive workflow kind (ADR 0120, 0122) reads from the store: the
// page's view of its library and plans, and an open run's step chip. The kind's
// keys, check and router note stay in core/workflow/domain/model/kinds/adaptive.ts;
// this feature registers the reader through its `workflowKinds` slot.

import type { Task } from "../../../../../core/task/domain/model/task.ts";
import { readAdaptive } from "../../../../../core/workflow/domain/model/adaptive-settings.ts";
import type { Workflow } from "../../../../../core/workflow/domain/model/workflow.ts";
import type { KindRunStep } from "../../../../../core/workflow/domain/model/workflow-run.ts";
import type { WorkflowKindReader } from "../../../../../core/workflow/ports/out/workflow-kind.reader.ts";
import type { WorkflowKindDeps } from "../../../../types.ts";
import {
  type AdaptiveKindView,
  planView,
} from "../../../domain/model/plan-progress.ts";

export class SqliteAdaptiveWorkflowKindReader implements WorkflowKindReader {
  constructor(
    private readonly deps: Pick<WorkflowKindDeps, "tasks" | "repositories">,
  ) {}

  view(wf: Workflow): AdaptiveKindView | undefined {
    const { plans } = this.deps.repositories;
    if (!plans) return undefined;
    const st = readAdaptive(wf);
    const { library, ...settings } = st;
    return {
      settings,
      library,
      plans: plans
        .byWorkflow(wf.name)
        .map((p) => planView(p, st, this.runOf(p.taskId))),
    };
  }

  /** An open run's chip: the first step that runs now, and how far the plan is. */
  runStep(wf: Workflow, task: Task): KindRunStep | undefined {
    const plan = this.deps.repositories.plans?.get(task.id);
    if (!plan) return undefined;
    const v = planView(plan, readAdaptive(wf), this.runOf(plan.taskId));
    const step = v.current[0];
    if (step === undefined || v.total === 0) return undefined;
    return {
      step,
      stepIndex: Math.min(v.done + 1, v.total),
      steps: v.total,
    };
  }

  private runOf(taskId: string) {
    return {
      task: this.deps.tasks.get(taskId),
      children: this.deps.tasks.children(taskId),
    };
  }
}
