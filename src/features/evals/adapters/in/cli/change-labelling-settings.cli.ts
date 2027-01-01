// `pnpm cli evals labelling on|off`: the labelling switch and its limits.
import { UsageError } from "../../../../../adapters/in/cli/commands.ts";
import { ChangeLabellingSettingsCommand } from "../../../commands/change-labelling-settings/change-labelling-settings.command.ts";
import type { LabellingSettings } from "../../../domain/model/label-job.ts";
import {
  isAmountUsd,
  isRunningLimit,
} from "../../../domain/model/labelling-item.ts";
import { type Ctx, numberFlag } from "./flags.cli.ts";

/** The dispatcher's switch and limits on one line. */
export function labellingSettingsLine(s: LabellingSettings): string {
  return `labelling ${s.enabled ? "on" : "off"}: max running ${s.maxRunning}, $${s.dailyUsd.toFixed(2)} a day, $${s.taskUsd.toFixed(2)} a task`;
}

export function labellingSwitch(ctx: Ctx, enabled: boolean): number {
  const maxRunning = numberFlag(
    ctx.flags,
    "max-running",
    isRunningLimit,
    "a whole number above 0",
  );
  const [dailyUsd, taskUsd] = ["daily-usd", "task-usd"].map((name) =>
    numberFlag(ctx.flags, name, isAmountUsd, "a number of USD above 0"),
  );
  const settings = ctx.features.evals.labelling.changeLabellingSettings.execute(
    new ChangeLabellingSettingsCommand({
      enabled,
      ...(maxRunning !== undefined && { maxRunning }),
      ...(dailyUsd !== undefined && { dailyUsd }),
      ...(taskUsd !== undefined && { taskUsd }),
    }),
  );
  ctx.out(
    ctx.json
      ? JSON.stringify(settings, null, 2)
      : labellingSettingsLine(settings),
  );
  return 0;
}
