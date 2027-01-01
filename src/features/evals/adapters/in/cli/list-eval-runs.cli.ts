// `pnpm cli evals runs [<target>]`: runs, newest first.
import { UsageError } from "../../../../../adapters/in/cli/usage-error.ts";
import type { EvalRun } from "../../../domain/model/eval-run.ts";
import { ListEvalRunsQuery } from "../../../queries/list-eval-runs/list-eval-runs.query.ts";
import type { Ctx } from "./flags.cli.ts";

/** One line per run: id, target, suite, status, cost, start, who started it. */
function runListLines(runs: EvalRun[]): string[] {
  return runs.map((r) =>
    [
      r.id.padEnd(10),
      r.target.padEnd(18),
      r.suite.padEnd(11),
      r.status.padEnd(9),
      `$${r.costUsd.toFixed(2)}`.padEnd(7),
      r.startedAt.slice(0, 16).replace("T", " "),
      `by ${r.createdBy}`,
    ].join(" "),
  );
}

export function runs(ctx: Ctx, args: string[]): number {
  const [target, ...extra] = args;
  if (extra.length > 0) {
    throw new UsageError("evals runs needs at most one <target>");
  }
  const list = ctx.features.evals.runs.listEvalRuns.execute(
    new ListEvalRunsQuery(target),
  );
  if (ctx.json) {
    ctx.out(JSON.stringify({ runs: list }, null, 2));
    return 0;
  }
  for (const line of runListLines(list)) ctx.out(line);
  if (list.length === 0) ctx.out("no runs");
  return 0;
}
