import type { Hono } from "hono";
import { wrongShape } from "../../../../../adapters/in/http/error.mapper.ts";
import type { ShapeListResponse } from "../../../../../contract/shapes.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import type { ShapeStatus } from "../../../domain/model/shape.ts";
import { ListShapesQuery } from "../../../queries/list-shapes/list-shapes.query.ts";

const STATUSES: readonly ShapeStatus[] = [
  "active",
  "draft",
  "archived",
  "expired",
];

/** `?status=active,archived`, or `all`; the active ones without it. */
function statusesOf(raw: string | undefined): readonly ShapeStatus[] {
  if (raw === undefined) return ["active"];
  if (raw === "all") return STATUSES;
  const asked = raw.split(",") as ShapeStatus[];
  if (!asked.every((s) => STATUSES.includes(s))) {
    throw wrongShape(`status is \`all\` or among: ${STATUSES.join(", ")}`);
  }
  return asked;
}

export function listShapesRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.get("/api/workflow-shapes", (c) => {
    const shapes = deps.features.shapes.list.execute(
      new ListShapesQuery({ kind: "human" }, statusesOf(c.req.query("status"))),
    );
    return c.json({ shapes } satisfies ShapeListResponse);
  });
}
