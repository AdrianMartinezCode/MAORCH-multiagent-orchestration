import type { Hono } from "hono";
import type { WorkflowDetailView } from "../../../../contract/views.ts";
import type { FindWorkflowPort } from "../../../../core/workflow/ports/in/find-workflow.port.ts";
import { FindWorkflowQuery } from "../../../../core/workflow/queries/find-workflow/find-workflow.query.ts";
import { workflowRowResponse } from "./workflow-row.response.ts";

export function findWorkflowRoute(
  app: Hono,
  findWorkflow: FindWorkflowPort,
): void {
  app.get("/api/workflows/:name", (c) => {
    const { entry, errors, body, steps, runs, kindView } = findWorkflow.execute(
      new FindWorkflowQuery(c.req.param("name")),
    );
    // The detail's `runs` is the list itself; the row's `runs` is its count.
    const detail: WorkflowDetailView = {
      ...workflowRowResponse(entry, errors),
      dir: entry.dir,
      body,
      steps,
      runs,
      ...(kindView !== undefined && { kindView }),
    };
    return c.json(detail);
  });
}
