// What a workflow kind another feature adds reads of its own (ADR 0122, 0123):
// extra data for the page and the step an open run is at. The verification loop
// needs none: its rules are domain (loop-run.ts).

import type { Task } from "../../../task/domain/model/task.ts";
import type { Workflow } from "../../domain/model/workflow.ts";
import type {
  KindRunStep,
  WorkflowRun,
} from "../../domain/model/workflow-run.ts";

export interface WorkflowKindReader {
  /** Extra data for the page, `kindView` in `GET /api/workflows/:name`. */
  view?(workflow: Workflow, runs: WorkflowRun[]): unknown;
  /**
   * The step an open run task is at, in place of the root-file rule of ADR
   * 0115; undefined means no step. Called only for open tasks.
   */
  runStep?(workflow: Workflow, task: Task): KindRunStep | undefined;
}

/** The reader of `kind`; undefined when no feature adds one. */
export type WorkflowKindReaders = (
  kind: string,
) => WorkflowKindReader | undefined;
