// `pnpm cli evals run <target>` (ADR 0162 §6): prints the run id at once, then
// waits for the grades.
import { UsageError } from "../../../../../adapters/in/cli/usage-error.ts";
import { DomainError } from "../../../../../core/shared/domain.error.ts";
import { StartEvalRunCommand } from "../../../commands/start-eval-run/start-eval-run.command.ts";
import { MAX_TRIALS } from "../../../domain/model/run-plan.ts";
import type { StartedEvalRun } from "../../../ports/in/start-eval-run.port.ts";
import { type Ctx, numberFlag, one } from "./flags.cli.ts";

const SUITES = ["regression", "capability", "holdout"];

export async function startRun(ctx: Ctx, args: string[]): Promise<number> {
  const [target, ...extra] = args;
  if (!target || extra.length > 0) {
    throw new UsageError("evals run needs <target>");
  }
  const suite = one(ctx.flags, "suite");
  if (suite !== undefined && !SUITES.includes(suite)) {
    throw new UsageError(
      `--suite must be one of ${SUITES.join(", ")}, got '${suite}'`,
    );
  }
  const trials = numberFlag(
    ctx.flags,
    "trials",
    (n) => Number.isInteger(n) && n >= 1 && n <= MAX_TRIALS,
    `a whole number from 1 to ${MAX_TRIALS}`,
  );
  const budgetUsd = numberFlag(
    ctx.flags,
    "budget",
    (n) => Number.isFinite(n) && n > 0,
    "a number of USD above 0",
  );
  const { features } = await ctx.taskDeps();
  let started: StartedEvalRun;
  try {
    started = features.evals.runs.startEvalRun.execute(
      new StartEvalRunCommand(target, "human", suite, trials, budgetUsd),
    );
  } catch (err) {
    if (!(err instanceof DomainError)) throw err;
    ctx.err(err.message);
    return 1;
  }
  // The id first: it is the contract, and the run goes on after this line.
  ctx.out(started.runId);
  // The trials are tasks that a running `serve` carries out; this process grades them.
  const report = await started.done;
  if (report.error) ctx.err(`run ${report.runId} failed: ${report.error}`);
  return report.status === "error" ? 1 : 0;
}
