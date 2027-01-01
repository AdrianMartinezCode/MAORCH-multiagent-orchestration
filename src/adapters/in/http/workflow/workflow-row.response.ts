import type { WorkflowRowFields } from "../../../../contract/views.ts";
import type { WorkflowEntry } from "../../../../core/workflow/domain/model/workflow-listing.ts";

/** What the list and the detail both say of a workflow. */
export type WorkflowRowResponse = WorkflowRowFields;

export function workflowRowResponse(
  w: WorkflowEntry,
  errors: string[],
): WorkflowRowResponse {
  // A plugin's workflow is `<plugin>.<folder>`; core's names hold no dot (ADR 0154).
  const dot = w.name.indexOf(".");
  return {
    name: w.name,
    ...(dot > 0 && { plugin: w.name.slice(0, dot) }),
    owner: w.owner,
    ...(w.ownerId !== undefined && { ownerId: w.ownerId }),
    ...(w.description !== undefined && { description: w.description }),
    ...(w.kind !== undefined && { kind: w.kind }),
    files: w.files ?? 0,
    subWorkflows: w.subWorkflows ?? 0,
    attachedBy: [...w.attachedBy],
    errors,
  };
}
