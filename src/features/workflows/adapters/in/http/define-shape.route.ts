import type { Hono } from "hono";
import type { ShapeDetailResponse } from "../../../../../contract/shapes.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { GetShapeQuery } from "../../../queries/get-shape/get-shape.query.ts";
import { DefineShapeRequest } from "./define-shape.request.ts";

export function defineShapeRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.post("/api/workflow-shapes", async (c) => {
    const body = await c.req.json().catch(() => null);
    const { shapes } = deps.features;
    const { id } = shapes.define.execute(
      DefineShapeRequest.parse(body).toCommand(),
    );
    const detail: ShapeDetailResponse = shapes.get.execute(
      new GetShapeQuery({ kind: "human" }, id),
    );
    return c.json(detail, 201);
  });
}
