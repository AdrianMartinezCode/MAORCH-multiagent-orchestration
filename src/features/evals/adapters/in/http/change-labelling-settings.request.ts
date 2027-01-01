// The body of `PUT /api/evals/labelling/settings`: the settings to change.
import { wrongShape } from "../../../../../adapters/in/http/error.mapper.ts";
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

export class ChangeLabellingSettingsRequest {
  private constructor(private readonly patch: Partial<LabellingSettings>) {}

  /** `body` is undefined when it was not JSON. */
  static parse(body: unknown): ChangeLabellingSettingsRequest {
    if (body === undefined) throw wrongShape("body must be JSON");
    const o = (typeof body === "object" && body !== null ? body : {}) as Record<
      string,
      unknown
    >;
    const patch: Record<string, unknown> = {};
    for (const [field, { ok, what }] of Object.entries(SETTINGS)) {
      if (o[field] === undefined) continue;
      if (!ok(o[field])) throw wrongShape(`${field} must be ${what}`, field);
      patch[field] = o[field];
    }
    return new ChangeLabellingSettingsRequest(
      patch as Partial<LabellingSettings>,
    );
  }

  toCommand(): ChangeLabellingSettingsCommand {
    return new ChangeLabellingSettingsCommand(this.patch);
  }
}
