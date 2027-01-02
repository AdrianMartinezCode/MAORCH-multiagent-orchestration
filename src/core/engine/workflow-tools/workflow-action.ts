import type { FeatureAction } from "../../../features/types.ts";
import type { ToolCall } from "../../turn/domain/model/tool-call.ts";

/** A read of a workflow's router, or of one of its files. */
export type ReadWorkflow = {
  kind: "read_workflow";
  workflow: string;
  file?: string;
};

const asFeature = (action: ReadWorkflow) => action as unknown as FeatureAction;
/** The `read_workflow` feature action as the action it is. */
export const asRead = (action: FeatureAction) =>
  action as unknown as ReadWorkflow;

const nonEmpty = (v: unknown): v is string =>
  typeof v === "string" && v.trim() !== "";

/** Parses a `read_workflow` call, or explains why it cannot. */
export function toWorkflowAction(
  call: ToolCall,
): { action: FeatureAction } | { error: string } {
  const { workflow, file } = call.args;
  if (!nonEmpty(workflow) || (file !== undefined && !nonEmpty(file))) {
    return {
      error:
        "read_workflow needs a non-empty string 'workflow' and, if given, a non-empty string 'file'",
    };
  }
  return {
    action: asFeature({
      kind: "read_workflow",
      workflow: workflow.trim().replace(/^\/+|\/+$/g, ""),
      ...(file !== undefined && { file: file.trim() }),
    }),
  };
}

export const workflowTerm = (action: FeatureAction) => [
  "read_workflow",
  asRead(action).workflow,
];
