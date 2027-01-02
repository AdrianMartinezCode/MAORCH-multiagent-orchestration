import type { Hono } from "hono";
import type { ShapeDetailResponse } from "../../../../../contract/shapes.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { GetShapeQuery } from "../../../queries/get-shape/get-shape.query.ts";
import { ChangeShapeRequest } from "./change-shape.request.ts";

export function changeShapeRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.put("/api/workflow-shapes/:ref", async (c) => {
    const body = await c.req.json().catch(() => null);
    const { shapes } = deps.features;
    const { id } = shapes.change.execute(
      ChangeShapeRequest.parse(body).toCommand(c.req.param("ref")),
    );
    const detail: ShapeDetailResponse = shapes.get.execute(
      new GetShapeQuery({ kind: "human" }, id),
    );
    return c.json(detail);
  });
}
