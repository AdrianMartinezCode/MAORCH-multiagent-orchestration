import type { FeatureTool } from "../../../features/types.ts";
import { executeWorkflow } from "./execute-workflow.ts";
import { toWorkflowAction, workflowTerm } from "./workflow-action.ts";
import { READ_WORKFLOW_SPEC } from "./workflow-tool-specs.ts";

/** `read_workflow` (ADR 0108): every agent has it; the gate allows only its own workflows. */
export const READ_WORKFLOW: FeatureTool = {
  name: READ_WORKFLOW_SPEC.name,
  kind: READ_WORKFLOW_SPEC.name,
  description: READ_WORKFLOW_SPEC.description,
  inputSchema: READ_WORKFLOW_SPEC.parameters,
  toAction: toWorkflowAction,
  term: workflowTerm,
  execute: executeWorkflow,
};

export const WORKFLOWS_TOOLS: FeatureTool[] = [READ_WORKFLOW];
