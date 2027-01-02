// Workflow shapes over HTTP, for the human: the later page and scripts.

import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { archiveShapeRoute } from "./archive-shape.route.ts";
import { changeShapeRoute } from "./change-shape.route.ts";
import { defineShapeRoute } from "./define-shape.route.ts";
import { getShapeRoute } from "./get-shape.route.ts";
import { listDefaultShapesRoute } from "./list-default-shapes.route.ts";
import { listShapeVersionsRoute } from "./list-shape-versions.route.ts";
import { listShapesRoute } from "./list-shapes.route.ts";
import { switchDefaultShapesRoute } from "./switch-default-shapes.route.ts";

export function shapeRoutes(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  listShapesRoute(app, deps);
  // Before `:ref`, which would take `defaults` for a name.
  listDefaultShapesRoute(app, deps);
  switchDefaultShapesRoute(app, deps);
  getShapeRoute(app, deps);
  listShapeVersionsRoute(app, deps);
  defineShapeRoute(app, deps);
  changeShapeRoute(app, deps);
  archiveShapeRoute(app, deps);
}
