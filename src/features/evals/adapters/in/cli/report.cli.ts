// `evals report`: opens a report as the human (ADR 0173), through the same use
// case as every other trigger.
import { UsageError } from "../../../../../adapters/in/cli/commands.ts";
import { DomainError } from "../../../../../core/shared/domain.error.ts";
import type { CliCommand } from "../../../../adapter-types.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { OpenReportCommand } from "../../../commands/open-report/open-report.command.ts";
import type { OpenedReport } from "../../../domain/model/report.ts";
import { reportView } from "../../../domain/model/report-view.ts";
import { parseReport } from "../turn/report.args.ts";

type Ctx = Parameters<CliCommand["run"]>[0];

/** A flag that holds one value, or undefined; a bare flag or a list is a usage error. */
function one(flags: Ctx["flags"], name: string): string | undefined {
  const v = flags[name];
  if (v === undefined) return undefined;
  if (typeof v !== "string") throw new UsageError(`--${name} needs a value`);
  return v;
}

export function reportCommand(
  ctx: Ctx,
  args: string[],
  deps: FeatureDeps,
): number {
  if (args.length !== 2) {
    throw new UsageError("evals report needs <target> and <what>");
  }
  const [target, what] = args;
  const tasks = ctx.flags.task;
  if (tasks !== undefined && !Array.isArray(tasks)) {
    throw new UsageError("--task needs a value");
  }
  const parsed = parseReport({
    target,
    what,
    kind: one(ctx.flags, "kind"),
    ...(tasks !== undefined && { task_ids: tasks }),
    ...(one(ctx.flags, "expected") !== undefined && {
      expected: one(ctx.flags, "expected"),
    }),
  });
  if ("error" in parsed) {
    throw new UsageError(parsed.error.replace(/^report_behaviour's /, ""));
  }
  let made: OpenedReport;
  try {
    made = deps.features.evals.reports.openReport.execute(
      new OpenReportCommand({ ...parsed.action, reporter: "human" }),
    );
  } catch (e) {
    if (!(e instanceof DomainError)) throw e;
    ctx.err(e.message);
    return 1;
  }
  const { report: r, outcome, startError } = made;
  if (ctx.json) {
    ctx.out(JSON.stringify({ report: reportView(r), outcome }, null, 2));
  } else {
    // The id first: it is the contract.
    ctx.out(
      outcome === "opened"
        ? `${r.id} open (waits for the weekly review)`
        : `${r.id} ${outcome === "joined" ? "joined" : "started"} investigation ${r.investigationTask}`,
    );
  }
  if (startError !== undefined) {
    ctx.err(`recorded, but its investigation did not start: ${startError}`);
    return 1;
  }
  return 0;
}
