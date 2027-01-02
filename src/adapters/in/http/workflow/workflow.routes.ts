// `GET /api/workflows` and `GET /api/workflows/:name`, read on each call from
// the shapes, their runs and the old runs, as `pnpm cli workflows` is. Shapes of
// one name in several scopes are one row.
import type { Hono } from "hono";
import type { FindWorkflowPort } from "../../../../core/workflow/ports/in/find-workflow.port.ts";
import type { ListWorkflowsPort } from "../../../../core/workflow/ports/in/list-workflows.port.ts";
import { findWorkflowRoute } from "./find-workflow.route.ts";
import { listWorkflowsRoute } from "./list-workflows.route.ts";

export function workflowRoutes(
  app: Hono,
  deps: {
    workflowViews: {
      listWorkflows: ListWorkflowsPort;
      findWorkflow: FindWorkflowPort;
    };
  },
): void {
  listWorkflowsRoute(app, deps.workflowViews.listWorkflows);
  findWorkflowRoute(app, deps.workflowViews.findWorkflow);
}
