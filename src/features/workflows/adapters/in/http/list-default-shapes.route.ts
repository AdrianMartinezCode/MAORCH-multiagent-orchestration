import type { Hono } from "hono";
import type { DefaultShapesResponse } from "../../../../../contract/shapes.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { ListDefaultShapesQuery } from "../../../queries/list-default-shapes/list-default-shapes.query.ts";

export function listDefaultShapesRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.get("/api/workflow-shapes/defaults", (c) => {
    const defaults = deps.features.shapes.listDefaults.execute(
      new ListDefaultShapesQuery(),
    );
    return c.json({ defaults } satisfies DefaultShapesResponse);
  });
}
