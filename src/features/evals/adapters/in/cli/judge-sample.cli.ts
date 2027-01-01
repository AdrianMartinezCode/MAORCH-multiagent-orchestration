// `pnpm cli evals judge`: the weekly sample of real tasks, judged now.
import { UsageError } from "../../../../../adapters/in/cli/usage-error.ts";
import { DomainError } from "../../../../../core/shared/domain.error.ts";
import { JudgeSampleCommand } from "../../../commands/judge-sample/judge-sample.command.ts";
import { ScorecardsError } from "../../../domain/errors/scorecards.error.ts";
import {
  SAMPLE_CAP_USD,
  type SampleReport,
} from "../../../domain/model/judge-sample.ts";
import { parseSince } from "../../../domain/model/since.ts";
import type { JudgeSamplePort } from "../../../ports/in/judge-sample.port.ts";
import { type Ctx, numberFlag, one } from "./flags.cli.ts";

/** Takes the port so a test can fake it. */
export async function judgeCommand(
  ctx: Ctx,
  args: string[],
  judgeSample: JudgeSamplePort,
): Promise<number> {
  if (args.length > 0) {
    throw new UsageError(
      "evals judge takes no arguments, only --target --since --stale --max-items",
    );
  }
  const target = one(ctx.flags, "target");
  const maxItems = numberFlag(
    ctx.flags,
    "max-items",
    (n) => Number.isInteger(n) && n >= 1,
    "a whole number of 1 or more",
  );
  const stale = ctx.flags.stale === true;
  if (stale && ctx.flags.since !== undefined) {
    throw new UsageError("--stale has no period, so it does not take --since");
  }
  let since: string | null = null;
  try {
    since = parseSince(one(ctx.flags, "since"), Date.now());
  } catch (e) {
    if (e instanceof ScorecardsError) throw new UsageError(e.message);
    throw e;
  }
  let report: SampleReport;
  try {
    report = await judgeSample.execute(
      new JudgeSampleCommand(
        target,
        since ?? undefined,
        stale || undefined,
        maxItems,
      ),
    );
  } catch (e) {
    if (!(e instanceof DomainError)) throw e;
    ctx.err(e.message);
    return 1;
  }
  if (ctx.json) {
    ctx.out(JSON.stringify(report, null, 2));
    return 0;
  }
  // The first pick is always judged, so nothing judged under the cap is no pick.
  if (stale && report.judged === 0 && !report.capped) {
    ctx.out("nothing is stale");
    return 0;
  }
  ctx.out(
    `judged ${report.judged}, cached ${report.cached}, unknown ${report.unknown}, cost $${report.costUsd.toFixed(2)}`,
  );
  if (report.capped)
    ctx.out(
      `capped: the $${SAMPLE_CAP_USD} cap of one call was reached; run it again for the rest`,
    );
  if (report.limited)
    ctx.out(
      `stopped early: ${report.created} new items judged, the limit of one call (--max-items); run it again for the rest`,
    );
  return 0;
}
