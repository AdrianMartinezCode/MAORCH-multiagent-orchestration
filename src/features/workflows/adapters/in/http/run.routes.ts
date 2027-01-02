// Workflow runs over HTTP, for the human: the later page and scripts.

import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { cancelRunRoute } from "./cancel-run.route.ts";
import { decideNodeRoute } from "./decide-node.route.ts";
import { getRunRoute } from "./get-run.route.ts";
import { listRunsRoute } from "./list-runs.route.ts";
import { reviseRunRoute } from "./revise-run.route.ts";

export function runRoutes(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  listRunsRoute(app, deps);
  getRunRoute(app, deps);
  cancelRunRoute(app, deps);
  decideNodeRoute(app, deps);
  reviseRunRoute(app, deps);
}
