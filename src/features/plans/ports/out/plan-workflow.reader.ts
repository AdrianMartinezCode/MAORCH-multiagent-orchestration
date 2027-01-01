import type { Workflow } from "../../../../core/workflow/domain/model/workflow.ts";

/** The workflows of plans, as their folders read now. */
export interface PlanWorkflowReader {
  /** Null when no workflow has the name, or its folder does not load. */
  find(name: string): Workflow | null;
  /** The workflow of a folder; throws `AgentConfigError` when it does not read. */
  load(dir: string): Workflow;
}
