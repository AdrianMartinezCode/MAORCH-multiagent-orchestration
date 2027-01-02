import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { FindTaskPlanQuery } from "../../../queries/find-task-plan/find-task-plan.query.ts";

/**
 * `GET /api/tasks/:id/plan` (ADR 0120): the plan of an adaptive workflow run,
 * as `GET /api/workflows/:name` shows it in `kindView.plans`; 404 when the task
 * has none.
 */
export function planRoutes(
  app: Hono,
  deps: { features: Pick<FeatureDeps["features"], "plans"> },
): void {
  app.get("/api/tasks/:id/plan", (c) => {
    const view = deps.features.plans.findTaskPlan.execute(
      new FindTaskPlanQuery(c.req.param("id")),
    );
    return view
      ? c.json(view)
      : c.json({ error: "no plan for this task" }, 404);
  });
}
