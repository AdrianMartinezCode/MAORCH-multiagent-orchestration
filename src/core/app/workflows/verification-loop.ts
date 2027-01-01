// What a verification-loop workflow reads from the store (ADR 0119): the
// page's view of its runs and an open run's step chip. Its keys, check and
// router note are core/domain/workflows/kinds/verification-loop.ts.

import type { Repositories } from "../../../ports/store/store.ts";
import type { Task } from "../../task/domain/model/task.ts";
import {
  loopFiles,
  loopSettings,
} from "../../workflow/domain/model/kinds/verification-loop.ts";
import {
  loopRun,
  loopRunStep,
  type VerificationLoopView,
} from "../../workflow/domain/model/loop-run.ts";
import type { Workflow } from "../../workflow/domain/model/workflow.ts";
import type { KindRuntime, KindViewContext } from "./kind-runtime.ts";

function view(wf: Workflow, ctx: KindViewContext): VerificationLoopView {
  const settings = loopSettings(wf);
  const files = loopFiles(wf);
  return {
    settings,
    ...files,
    runs: ctx.runs.map((r) =>
      loopRun(r, ctx.store.tasks.children(r.task), files, settings),
    ),
  };
}

function runStep(wf: Workflow, task: Task, store: Pick<Repositories, "tasks">) {
  return loopRunStep(wf, store.tasks.children(task.id));
}

export const verificationLoopRuntime: KindRuntime = { view, runStep };
