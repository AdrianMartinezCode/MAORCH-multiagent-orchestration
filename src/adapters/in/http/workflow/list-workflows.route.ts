import type { Hono } from "hono";
import type { WorkflowListingView } from "../../../../contract/views.ts";
import type { ListWorkflowsPort } from "../../../../core/workflow/ports/in/list-workflows.port.ts";
import { ListWorkflowsQuery } from "../../../../core/workflow/queries/list-workflows/list-workflows.query.ts";
import { workflowRowResponse } from "./workflow-row.response.ts";

export function listWorkflowsRoute(
  app: Hono,
  listWorkflows: ListWorkflowsPort,
): void {
  app.get("/api/workflows", (c) => {
    const listing = listWorkflows.execute(new ListWorkflowsQuery());
    const view: WorkflowListingView = {
      workflows: listing.workflows.map((w) => ({
        ...workflowRowResponse(
          w,
          listing.errors.filter((e) => e.dir === w.dir).map((e) => e.message),
        ),
        runs: w.runs,
        running: w.running,
      })),
      errors: listing.errors.map(({ file, message }) => ({ file, message })),
      unresolved: [...listing.unresolved],
    };
    return c.json(view);
  });
}
