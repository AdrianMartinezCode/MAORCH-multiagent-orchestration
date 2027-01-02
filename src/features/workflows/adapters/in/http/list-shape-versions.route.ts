import type { Hono } from "hono";
import type { ShapeVersionsResponse } from "../../../../../contract/shapes.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { ListShapeVersionsQuery } from "../../../queries/list-shape-versions/list-shape-versions.query.ts";

export function listShapeVersionsRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.get("/api/workflow-shapes/:ref/versions", (c) => {
    const history: ShapeVersionsResponse =
      deps.features.shapes.versions.execute(
        new ListShapeVersionsQuery({ kind: "human" }, c.req.param("ref")),
      );
    return c.json(history);
  });
}
