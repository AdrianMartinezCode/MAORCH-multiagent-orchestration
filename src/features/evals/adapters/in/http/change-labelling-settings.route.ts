// The settings of automatic labelling: the switch and what it may spend.
import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { ChangeLabellingSettingsRequest } from "./change-labelling-settings.request.ts";

export function changeLabellingSettingsRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.put("/api/evals/labelling/settings", async (c) => {
    const body = await c.req.json().catch(() => undefined);
    const command = ChangeLabellingSettingsRequest.parse(body).toCommand();
    return c.json(
      deps.features.evals.labelling.changeLabellingSettings.execute(command),
    );
  });
}
