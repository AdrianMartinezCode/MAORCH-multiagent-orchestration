// `pnpm cli evals labelling run`: one item labelled now.
import { UsageError } from "../../../../../adapters/in/cli/usage-error.ts";
import { DomainError } from "../../../../../core/shared/domain.error.ts";
import { LabelItemCommand } from "../../../commands/label-item/label-item.command.ts";
import { type Ctx, one } from "./flags.cli.ts";

export async function labellingRun(ctx: Ctx, args: string[]): Promise<number> {
  const [ref, ...extra] = args;
  if (!ref || extra.length > 0) {
    throw new UsageError("evals labelling run needs <task_id>:<rubric>");
  }
  const agent = one(ctx.flags, "agent");
  const { features } = await ctx.taskDeps();
  let made: { taskId: string };
  try {
    made = features.evals.labelling.labelItem.execute(
      new LabelItemCommand(ref, ctx.flags.trial === true, agent),
    );
  } catch (e) {
    if (!(e instanceof DomainError)) throw e;
    ctx.err(e.message);
    return 1;
  }
  ctx.out(ctx.json ? JSON.stringify(made, null, 2) : made.taskId);
  return 0;
}
