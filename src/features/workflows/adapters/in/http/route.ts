import type { Hono } from "hono";
import type {
  WorkflowDetailView,
  WorkflowListingView,
  WorkflowRowFields,
  WorkflowRowView,
  WorkflowStepView,
} from "../../../../../contract/views.ts";
import type { WorkflowEntry } from "../../../../../core/workflow/domain/model/workflow-listing.ts";
import { FindWorkflowQuery } from "../../../../../core/workflow/queries/find-workflow/find-workflow.query.ts";
import { ListWorkflowsQuery } from "../../../../../core/workflow/queries/list-workflows/list-workflows.query.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";

export type {
  WorkflowDetailView,
  WorkflowListingView,
  WorkflowRowView,
  WorkflowStepView,
};

/** The detail's `runs` is the list itself; the row's `runs` is its count. */
type RowFields = WorkflowRowFields;

function rowOf(w: WorkflowEntry, errors: string[]): RowFields {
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
    attachedBy: w.attachedBy,
    errors,
  };
}

/**
 * `GET /api/workflows` and `GET /api/workflows/:name`, read on each call from
 * the same listing as `pnpm cli workflows` (ADR 0108). A name found under more
 * than one owner answers with the first in list order: shared, agents, teams.
 */
export function workflowsRoutes(
  app: Hono,
  deps: Pick<FeatureDeps, "workflowViews">,
): void {
  const { listWorkflows, findWorkflow } = deps.workflowViews;

  app.get("/api/workflows", (c) => {
    const listing = listWorkflows.execute(new ListWorkflowsQuery());
    const view: WorkflowListingView = {
      workflows: listing.workflows.map((w) => ({
        ...rowOf(
          w,
          listing.errors.filter((e) => e.dir === w.dir).map((e) => e.message),
        ),
        runs: w.runs,
        running: w.running,
      })),
      errors: listing.errors.map(({ file, message }) => ({ file, message })),
      unresolved: listing.unresolved,
    };
    return c.json(view);
  });

  app.get("/api/workflows/:name", (c) => {
    const { entry, errors, body, steps, runs, kindView } = findWorkflow.execute(
      new FindWorkflowQuery(c.req.param("name")),
    );
    const detail: WorkflowDetailView = {
      ...rowOf(entry, errors),
      dir: entry.dir,
      body,
      steps,
      runs,
      ...(kindView !== undefined && { kindView }),
    };
    return c.json(detail);
  });
}
