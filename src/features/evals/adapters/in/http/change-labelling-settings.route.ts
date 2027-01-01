// The settings of automatic labelling: the switch and what it may spend.
import type { Hono } from "hono";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { ChangeLabellingSettingsCommand } from "../../../commands/change-labelling-settings/change-labelling-settings.command.ts";
import type { LabellingSettings } from "../../../domain/model/label-job.ts";
import {
  isAmountUsd,
  isRunningLimit,
} from "../../../domain/model/labelling-item.ts";

/** What each labelling setting takes. */
const SETTINGS: Record<
  keyof LabellingSettings,
  { ok: (v: unknown) => boolean; what: string }
> = {
  enabled: { ok: (v) => typeof v === "boolean", what: "true or false" },
  maxRunning: { ok: isRunningLimit, what: "a whole number above 0" },
  dailyUsd: { ok: isAmountUsd, what: "a number above 0" },
  taskUsd: { ok: isAmountUsd, what: "a number above 0" },
};

export function changeLabellingSettingsRoute(
  app: Hono,
  deps: Pick<FeatureDeps, "features">,
): void {
  app.put("/api/evals/labelling/settings", async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "body must be JSON" }, 400);
    }
    const o = (typeof body === "object" && body !== null ? body : {}) as Record<
      string,
      unknown
    >;
    const patch: Record<string, unknown> = {};
    for (const [field, { ok, what }] of Object.entries(SETTINGS)) {
      if (o[field] === undefined) continue;
      if (!ok(o[field])) {
        return c.json({ error: `${field} must be ${what}`, field }, 400);
      }
      patch[field] = o[field];
    }
    return c.json(
      deps.features.evals.labelling.changeLabellingSettings.execute(
        new ChangeLabellingSettingsCommand(patch as Partial<LabellingSettings>),
      ),
    );
  });
}
