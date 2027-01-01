import type { Hono } from "hono";
import {
  type AdaptiveSettings,
  readAdaptive,
} from "../../../../../core/workflow/domain/model/adaptive-settings.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { planView } from "../../../domain/model/plan-progress.ts";

/**
 * `GET /api/tasks/:id/plan` (ADR 0120): the plan of an adaptive workflow run,
 * as `GET /api/workflows/:name` shows it in `kindView.plans`; 404 when the task
 * has none. Agents are resolved through the workflow's library when it loads.
 */
export function planRoutes(
  app: Hono,
  deps: {
    workflows: Pick<FeatureDeps["workflows"], "workflows" | "workflow">;
    store: Pick<FeatureDeps["store"], "tasks" | "plans">;
  },
): void {
  app.get("/api/tasks/:id/plan", (c) => {
    const plan = deps.store.plans.get(c.req.param("id"));
    if (!plan) return c.json({ error: "no plan for this task" }, 404);
    const entry = deps.workflows
      .workflows()
      .workflows.find((w) => w.name === plan.workflow);
    let settings: AdaptiveSettings | undefined;
    try {
      if (entry) {
        settings = readAdaptive(deps.workflows.workflow(entry.dir));
      }
    } catch {
      // A broken folder still shows the stored plan, with agents as written.
    }
    return c.json(
      planView(plan, settings, {
        task: deps.store.tasks.get(plan.taskId),
        children: deps.store.tasks.children(plan.taskId),
      }),
    );
  });
}
