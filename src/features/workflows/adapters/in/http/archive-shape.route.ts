import type { Hono } from "hono";
import type { ShapeMovedResponse } from "../../../../../contract/shapes.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { ArchiveShapeCommand } from "../../../commands/archive-shape/archive-shape.command.ts";

export function archiveShapeRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  for (const [action, restore] of [
    ["archive", false],
    ["restore", true],
  ] as const) {
    app.post(`/api/workflow-shapes/:ref/${action}`, (c) => {
      const shape = deps.features.shapes.archive.execute(
        new ArchiveShapeCommand(
          { actor: { kind: "human" }, tainted: false },
          c.req.param("ref") as string,
          restore,
        ),
      );
      return c.json({ shape } satisfies ShapeMovedResponse);
    });
  }
}
