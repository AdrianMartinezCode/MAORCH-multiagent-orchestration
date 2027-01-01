// `feedback reactions status | on | off | cap <n> | model <haiku|sonnet>`
// (ADR 0172). A value out of range is the use case's refusal, which `main`
// answers as a usage error.

import type { CommandContext } from "../../../../../adapters/in/cli/command-context.ts";
import { UsageError } from "../../../../../adapters/in/cli/usage-error.ts";
import { ChangeReactionSettingsCommand } from "../../../commands/change-reaction-settings/change-reaction-settings.command.ts";
import { showReactions } from "./get-reaction-settings.cli.ts";

const REACTIONS_USAGE =
  "feedback reactions status|on|off|cap <n>|model haiku|sonnet";

function setReactions(
  ctx: Pick<CommandContext, "features" | "out">,
  change: ChangeReactionSettingsCommand["change"],
): void {
  ctx.features.feedback.changeReactionSettings.execute(
    new ChangeReactionSettingsCommand(change),
  );
  showReactions(ctx);
}

export function reactionsCommand(
  ctx: Pick<CommandContext, "features" | "out">,
  args: string[],
): void {
  const [sub, value, ...extra] = args;
  const usage = new UsageError(`usage: ${REACTIONS_USAGE}`);
  if (extra.length > 0) throw usage;
  if (sub === "status" && value === undefined) showReactions(ctx);
  else if ((sub === "on" || sub === "off") && value === undefined)
    setReactions(ctx, { enabled: sub === "on" });
  else if (sub === "cap" && value !== undefined)
    setReactions(ctx, { dailyCap: Number(value) });
  else if (sub === "model" && value !== undefined)
    setReactions(ctx, { model: value });
  else throw usage;
}
