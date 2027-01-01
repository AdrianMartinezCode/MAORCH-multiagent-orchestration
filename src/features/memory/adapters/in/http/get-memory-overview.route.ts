import type { Hono } from "hono";
import { defaultMemoryRoot } from "../../../../../adapters/out/definitions/memory-root.ts";
import type { RouteEnv } from "../../../../adapter-types.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { GetMemoryOverviewQuery } from "../../../queries/get-memory-overview/get-memory-overview.query.ts";

export function getMemoryOverviewRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
  env: RouteEnv,
): void {
  app.get("/api/memory", (c) =>
    c.json(
      deps.features.memory.getMemoryOverview.execute(
        new GetMemoryOverviewQuery(env.memoryRoot ?? defaultMemoryRoot()),
      ),
    ),
  );
}
