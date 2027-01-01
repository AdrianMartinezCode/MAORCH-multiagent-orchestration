// `pnpm cli evals label`: a person's label of a judged task.
import { UsageError } from "../../../../../adapters/in/cli/usage-error.ts";
import { RecordLabelCommand } from "../../../commands/record-label/record-label.command.ts";
import { LabelError } from "../../../domain/errors/label.error.ts";
import type { Ctx } from "./flags.cli.ts";

export function labelCommand(ctx: Ctx, args: string[]): number {
  const [taskId, rubric, verdict, ...extra] = args;
  if (!taskId || !rubric || extra.length > 0) {
    throw new UsageError("evals label needs <task_id> <rubric> pass|fail");
  }
  if (verdict !== "pass" && verdict !== "fail") {
    throw new UsageError(`verdict must be pass or fail, got '${verdict}'`);
  }
  try {
    const { split } = ctx.features.evals.labels.recordLabel.execute(
      new RecordLabelCommand(taskId, rubric, verdict, "human"),
    );
    ctx.out(`labeled ${taskId} ${rubric} ${verdict} (split ${split})`);
    return 0;
  } catch (e) {
    if (!(e instanceof LabelError)) throw e;
    ctx.err(e.message);
    return 1;
  }
}
