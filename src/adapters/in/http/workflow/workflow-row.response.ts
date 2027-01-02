import type { WorkflowRowFields } from "../../../../contract/views.ts";
import { pluginOf } from "../../../../core/plugin/domain/model/plugin-id.ts";
import type { WorkflowEntry } from "../../../../core/workflow/domain/model/workflow-listing.ts";

/** What the list and the detail both say of a workflow. */
export type WorkflowRowResponse = WorkflowRowFields;

/** The names are those the page knew when a workflow was a folder; `files` are its steps. */
export function workflowRowResponse(w: WorkflowEntry): WorkflowRowResponse {
  // A plugin's shape is `<plugin>.<name>`; core's names hold no dot (ADR 0154).
  const plugin = pluginOf(w.name);
  return {
    name: w.name,
    ...(plugin !== undefined && { plugin }),
    owner: w.owner,
    ...(w.ownerId !== undefined && { ownerId: w.ownerId }),
    ...(w.description !== undefined && { description: w.description }),
    kind: "sequence",
    files: w.steps,
    subWorkflows: 0,
    attachedBy: [...w.attachedBy],
    errors: [],
  };
}
