import type { Workflow } from "../../../../core/workflow/domain/model/workflow.ts";

/** The workflow a stored plan names, as its folder reads now. */
export interface PlanWorkflowReader {
  /** Null when no workflow has the name, or its folder does not load. */
  find(name: string): Workflow | null;
}
