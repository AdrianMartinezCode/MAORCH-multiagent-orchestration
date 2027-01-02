import type { CommandContext } from "../../../../../adapters/in/cli/command-context.ts";
import { GetReactionSettingsQuery } from "../../../queries/get-reaction-settings/get-reaction-settings.query.ts";

/** The setting as `status` prints it, with the calls made today against the cap. */
export function showReactions(
  ctx: Pick<CommandContext, "features" | "out">,
): void {
  const { settings, usedToday } =
    ctx.features.feedback.getReactionSettings.execute(
      new GetReactionSettingsQuery(),
    );
  ctx.out(`reactions: ${settings.enabled ? "on" : "off"}`);
  ctx.out(`model: ${settings.model}`);
  ctx.out(`daily cap: ${settings.dailyCap} (${usedToday} used today, UTC)`);
}
