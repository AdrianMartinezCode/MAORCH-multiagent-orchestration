// What the adaptive workflow kind (ADR 0120, 0122) reads from the store: the
// page's view of its library and plans, and an open run's step chip. The kind's
// keys, check and router note stay in core/workflow/domain/model/kinds/adaptive.ts;
// this feature registers the reader through its `workflowKinds` slot.

import { readAdaptive } from "../../../core/workflow/domain/model/adaptive-settings.ts";
import type { WorkflowKindReader } from "../../../core/workflow/ports/out/workflow-kind.reader.ts";
import type { WorkflowKindDeps } from "../../types.ts";
import {
  type AdaptiveKindView,
  planView,
} from "../domain/model/plan-progress.ts";

const runOf = (store: WorkflowKindDeps["store"], taskId: string) => ({
  task: store.tasks.get(taskId),
  children: store.tasks.children(taskId),
});

export const adaptiveKind = ({
  store,
}: WorkflowKindDeps): WorkflowKindReader => ({
  view(wf): AdaptiveKindView | undefined {
    const { plans } = store;
    if (!plans) return undefined;
    const st = readAdaptive(wf);
    const { library, ...settings } = st;
    return {
      settings,
      library,
      plans: plans
        .byWorkflow(wf.name)
        .map((p) => planView(p, st, runOf(store, p.taskId))),
    };
  },
  // An open run's chip: the first step that runs now, and how far the plan is.
  runStep(wf, task) {
    const plan = store.plans?.get(task.id);
    if (!plan) return undefined;
    const v = planView(plan, readAdaptive(wf), runOf(store, plan.taskId));
    const step = v.current[0];
    if (step === undefined || v.total === 0) return undefined;
    return {
      step,
      stepIndex: Math.min(v.done + 1, v.total),
      steps: v.total,
    };
  },
});
