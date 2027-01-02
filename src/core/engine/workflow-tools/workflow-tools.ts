import type { FeatureTool } from "../../../features/types.ts";
import { executeWorkflow } from "./execute-workflow.ts";
import { toWorkflowAction, workflowTerm } from "./workflow-action.ts";
import { READ_WORKFLOW_SPEC } from "./workflow-tool-specs.ts";

/** `read_workflow` (ADR 0108), replaced by `workflow`; the code behind it goes in 7f. */
export const READ_WORKFLOW: FeatureTool = {
  retired:
    '`read_workflow` is gone: workflows are shapes now. Use the tool `workflow`: `action: "list"` shows them and `action: "get"` reads one.',
  name: READ_WORKFLOW_SPEC.name,
  kind: READ_WORKFLOW_SPEC.name,
  description: READ_WORKFLOW_SPEC.description,
  inputSchema: READ_WORKFLOW_SPEC.parameters,
  toAction: toWorkflowAction,
  term: workflowTerm,
  execute: executeWorkflow,
};

export const WORKFLOWS_TOOLS: FeatureTool[] = [READ_WORKFLOW];
