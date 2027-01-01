import type { CommandContext } from "../../../../../adapters/in/cli/command-context.ts";
import { feedbackLine } from "../../../domain/model/feedback-view.ts";
import { ListFeedbackQuery } from "../../../queries/list-feedback/list-feedback.query.ts";

/** Lists feedback on task results and what was done about it (ADR 0126). */
export function listFeedbackCommand(
  ctx: Pick<CommandContext, "features" | "out">,
  opts: { taskId?: string; json: boolean },
): void {
  const list = ctx.features.feedback.listFeedback.execute(
    new ListFeedbackQuery("human", {
      ...(opts.taskId && { taskId: opts.taskId }),
      limit: 100,
    }),
  );
  if (opts.json) {
    ctx.out(JSON.stringify(list, null, 2));
    return;
  }
  if (list.length === 0) {
    ctx.out("no feedback");
    return;
  }
  for (const f of list) {
    ctx.out(feedbackLine(f));
    if (f.comment) ctx.out(`    comment: ${f.comment.replace(/\s+/g, " ")}`);
    // The rated agent's reviews of proposed notes (ADR 0184).
    for (const a of f.actions) {
      if (a.kind !== "review") continue;
      ctx.out(
        `    review: ${a.agent} ${a.verdict} ${a.op} ${a.scope}/${a.topic}: ${a.reason.replace(/\s+/g, " ")}`,
      );
    }
    if (f.resolution)
      ctx.out(`    outcome: ${f.resolution.replace(/\s+/g, " ")}`);
  }
}
