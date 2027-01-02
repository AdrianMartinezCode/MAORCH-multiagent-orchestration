import type { Hono } from "hono";
import type { DefaultSwitchResponse } from "../../../../../contract/shapes.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { SwitchDefaultShapesRequest } from "./switch-default-shapes.request.ts";

export function switchDefaultShapesRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.post("/api/workflow-shapes/defaults", async (c) => {
    const body = await c.req.json().catch(() => null);
    const switched: DefaultSwitchResponse =
      deps.features.shapes.switchDefaults.execute(
        SwitchDefaultShapesRequest.parse(body).toCommand(),
      );
    return c.json(switched);
  });
}
