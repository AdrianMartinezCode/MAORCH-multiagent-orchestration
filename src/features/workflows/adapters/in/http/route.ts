import type { Hono } from "hono";
import type {
  WorkflowDetailView,
  WorkflowListingView,
  WorkflowRowFields,
  WorkflowRowView,
  WorkflowStepView,
} from "../../../../../contract/views.ts";
import { RunReader } from "../../../../../core/app/queries/workflow-runs.ts";
import {
  loopFiles,
  loopSettings,
} from "../../../../../core/workflow/domain/model/kinds/verification-loop.ts";
import { loopRun } from "../../../../../core/workflow/domain/model/loop-run.ts";
import type {
  WorkflowEntry,
  WorkflowListing,
} from "../../../../../core/workflow/domain/model/workflow-listing.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { registry } from "../../../../registry.ts";

export type {
  WorkflowDetailView,
  WorkflowListingView,
  WorkflowRowView,
  WorkflowStepView,
};

/** The detail's `runs` is the list itself; the row's `runs` is its count. */
type RowFields = WorkflowRowFields;

function rowOf(w: WorkflowEntry, listing: WorkflowListing): RowFields {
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
    errors: listing.errors.filter((e) => e.dir === w.dir).map((e) => e.message),
  };
}

/**
 * `GET /api/workflows` and `GET /api/workflows/:name`, read on each call from
 * the same listing as `pnpm cli workflows` (ADR 0108). A name found under more
 * than one owner answers with the first in list order: shared, agents, teams.
 */
export function workflowsRoutes(
  app: Hono,
  deps: Pick<FeatureDeps, "workflows" | "agentsDir" | "store">,
): void {
  app.get("/api/workflows", (c) => {
    const listing = deps.workflows.workflows();
    const counts = new RunReader(deps.store, deps.workflows, listing).counts();
    const view: WorkflowListingView = {
      workflows: listing.workflows.map((w) => ({
        ...rowOf(w, listing),
        ...(counts.get(w.name) ?? { runs: 0, running: 0 }),
      })),
      errors: listing.errors.map(({ file, message }) => ({ file, message })),
      unresolved: listing.unresolved,
    };
    return c.json(view);
  });

  app.get("/api/workflows/:name", (c) => {
    const name = c.req.param("name");
    const listing = deps.workflows.workflows();
    const entry = listing.workflows.find((w) => w.name === name);
    if (!entry) return c.json({ error: `no workflow '${name}'` }, 404);
    const detail: WorkflowDetailView = {
      ...rowOf(entry, listing),
      dir: entry.dir,
      body: "",
      steps: [],
      runs: [],
    };
    detail.runs = new RunReader(deps.store, deps.workflows, listing).runs(name);
    // A broken folder keeps its errors and has no body or steps to show.
    if (detail.errors.length === 0) {
      const wf = deps.workflows.workflow(entry.dir);
      detail.body = wf.body;
      detail.steps = deps.workflows.workflowSteps(entry.dir);
      let extra: unknown;
      if (wf.kind === "verification-loop") {
        const settings = loopSettings(wf);
        const files = loopFiles(wf);
        extra = {
          settings,
          ...files,
          runs: detail.runs.map((r) =>
            loopRun(r, deps.store.tasks.children(r.task), files, settings),
          ),
        };
      } else {
        extra = registry.workflowKinds
          .get(wf.kind)
          ?.create({ store: deps.store, agentsDir: deps.agentsDir })
          .view?.(wf, detail.runs);
      }
      if (extra !== undefined) detail.kindView = extra;
    }
    return c.json(detail);
  });
}
