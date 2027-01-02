import type { Hono } from "hono";
import { wrongShape } from "../../../../../adapters/in/http/error.mapper.ts";
import type { ShapeDetailResponse } from "../../../../../contract/shapes.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { GetShapeQuery } from "../../../queries/get-shape/get-shape.query.ts";

function versionOf(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw wrongShape("version must be a positive integer", "version");
  }
  return n;
}

export function getShapeRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.get("/api/workflow-shapes/:ref", (c) => {
    const detail: ShapeDetailResponse = deps.features.shapes.get.execute(
      new GetShapeQuery(
        { kind: "human" },
        c.req.param("ref"),
        versionOf(c.req.query("version")),
      ),
    );
    return c.json(detail);
  });
}
