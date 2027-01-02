// `feedback confirm <fb_id>`: the person agrees with a rating read from their
// reaction (ADR 0172).

import { UsageError } from "../../../../../adapters/in/cli/usage-error.ts";
import type { CliCommand } from "../../../../adapter-types.ts";
import { ConfirmReactionCommand } from "../../../commands/confirm-reaction/confirm-reaction.command.ts";
import { GetFeedbackQuery } from "../../../queries/get-feedback/get-feedback.query.ts";

export async function confirmReactionCommand(
  ctx: Parameters<CliCommand["run"]>[0],
  args: string[],
): Promise<void> {
  const [id, ...extra] = args;
  if (!id || extra.length > 0) throw new UsageError("feedback confirm <fb_id>");
  const { getFeedback, confirmReaction } = ctx.features.feedback;
  // A confirmation may start a triage task: what that needs (the gate) is
  // built, and may fail, before anything is stored. Any other id is refused below.
  const found = getFeedback.execute(new GetFeedbackQuery(id));
  if (found?.source === "reaction") await ctx.taskDeps();
  const { reaction, next } = await confirmReaction.execute(
    new ConfirmReactionCommand(id),
  );
  ctx.out(
    `confirmed ${id}: ${reaction.rating} on ${reaction.taskId}, now the person's own rating`,
  );
  ctx.out(next);
}
