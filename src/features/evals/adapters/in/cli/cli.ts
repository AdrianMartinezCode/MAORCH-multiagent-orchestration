import { UsageError } from "../../../../../adapters/in/cli/commands.ts";
import { ListPluginsQuery } from "../../../../../core/plugin/queries/list-plugins/list-plugins.query.ts";
import type { CliCommand } from "../../../../adapter-types.ts";
import { scorecardLines, selfMeasuresLines } from "../../../app/render.ts";
import { readSelfMeasures } from "../../../app/self-measures.ts";
import { parseSince, scorecardsView } from "../../../app/view.ts";
import { ScorecardsError } from "../../../domain/errors/scorecards.error.ts";
import {
  SAMPLE_CAP_USD,
  SAMPLE_MAX_ITEMS,
} from "../../../domain/model/judge-sample.ts";
import { scorecardSources, scorecardsInput } from "../../out/fs/scorecards.ts";
import { loadAllCases } from "../../out/system/service.ts";
import { labellingSwitch } from "./change-labelling-settings.cli.ts";
import { type Ctx, one } from "./flags.cli.ts";
import { calibrationCommand } from "./get-calibration.cli.ts";
import { judgeCommand } from "./judge-sample.cli.ts";
import { labellingRun } from "./label-item.cli.ts";
import { runs } from "./list-eval-runs.cli.ts";
import { labellingList } from "./list-labelling-items.cli.ts";
import { labelCommand } from "./record-label.cli.ts";
import { reportCommand } from "./report.cli.ts";
import { reportsCommand } from "./reports.cli.ts";
import { startRun } from "./run-eval.cli.ts";
import { show } from "./show-eval-run.cli.ts";

/** `pnpm cli evals scorecard | run | runs | show | labelling` (ADR 0162 §2, §6). */
export const EVALS_CLI: CliCommand = {
  name: "evals",
  usage:
    "evals scorecard [<target>]              scorecards of agents and teams: success, rating, policy, weeks, versions\n" +
    "      [--since <ISO or Nd>] [--json]    (target: an agent id or team:<id>; none = all)\n" +
    "  evals run <target> [--suite <s>]      run a target's cases as real tasks; prints the run id at once,\n" +
    "      [--trials <k>] [--budget <usd>]   then waits for the grades (needs `serve` on this database)\n" +
    "  evals runs [<target>] [--json]        runs, newest first\n" +
    "  evals show <run_id> [--json]          one run: cases by trials, verdicts, reasons, pass@1, pass^k, policy and denials\n" +
    "  evals label <task_id> <rubric> pass|fail   your label of a judged task; prints its split (train, dev or test)\n" +
    "  evals calibration [--rubric <r>] [--json]  each judge against the labels: n, TPR, TNR, kappa and the calibrated flag\n" +
    `  evals judge [--target <t>] [--since <YYYY-MM-DD> | --stale] [--max-items <n>]  judge the week's sample of real tasks (rated ones, up to 5 per target), then those whose rubric changed since (--stale: only these); costs money, capped at $${SAMPLE_CAP_USD} and ${SAMPLE_MAX_ITEMS} new items (or --max-items) a call\n` +
    "  evals self [--since <ISO or Nd>] [--json]  how the evals team does: proposals confirmed, judge agreement, findings made cases, spend per week\n" +
    "  evals report <target> --kind <k> [--task <id>]... [--expected <text>] <what>  report something that looked wrong (kind: bug, bad-decision, suspicious, regression, other);\n" +
    "      a bug, bad-decision or regression (or a second report on the target in a week) starts an investigation, about $3 (needs `serve` on this database)\n" +
    "  evals reports [--target <t>] [--status open|investigating|closed] [--json]  the reports, newest first, with verdicts\n" +
    "  evals labelling [--state <s>] [--json]  judged items and their automatic labelling: queued, working, labelled, needs_human or failed\n" +
    "  evals labelling on|off [--max-running <n>] [--daily-usd <x>] [--task-usd <y>]  the labelling switch and its limits\n" +
    "  evals labelling run <task_id>:<rubric> [--trial] [--agent <id>]  label one item now and print the task id (needs `serve` on this database); --trial records nothing",
  async run(ctx, rest) {
    const [sub, ...args] = rest;
    const judge = async () =>
      (await ctx.taskDeps()).features.evals.judging.judgeSample;
    switch (sub) {
      case "scorecard":
        return scorecard(ctx, args);
      case "run":
        return startRun(ctx, args);
      case "runs":
        return runs(ctx, args);
      case "show":
        return show(ctx, args);
      case "label":
        return labelCommand(ctx, args);
      case "calibration":
        return calibrationCommand(ctx, args);
      case "judge":
        return judgeCommand(ctx, args, await judge());
      case "self":
        return self(ctx, args);
      case "report":
        return reportCommand(ctx, args, await ctx.taskDeps());
      case "reports":
        return reportsCommand(ctx, args);
      case "labelling":
        return labelling(ctx, args);
      default:
        throw new UsageError(
          "evals needs: scorecard | run | runs | show | label | calibration | judge | self | report | reports | labelling",
        );
    }
  },
};

function scorecard(ctx: Ctx, args: string[]): number {
  const [target, ...extra] = args;
  if (extra.length > 0) {
    throw new UsageError("evals scorecard needs at most one <target>");
  }
  const since = ctx.flags.since;
  if (since !== undefined && typeof since !== "string") {
    throw new UsageError("--since needs a value");
  }
  let view: ReturnType<typeof scorecardsView>;
  try {
    const input = scorecardsInput(scorecardSources(ctx), ctx.store.evals);
    view = scorecardsView(input, {
      ...(target && { target }),
      since: parseSince(since, Date.now()),
    });
  } catch (e) {
    if (e instanceof ScorecardsError && e.code === "bad_request") {
      throw new UsageError(e.message);
    }
    throw e;
  }
  for (const e of view.errors) {
    ctx.err(`${e.file}${e.field ? ` ${e.field}` : ""}: ${e.problem}`);
  }
  // A named target whose profile is not there has no scorecard to show.
  if (target && view.scorecards.length === 0) return 1;
  if (ctx.json) {
    ctx.out(JSON.stringify(view, null, 2));
    return 0;
  }
  view.scorecards.forEach((card, i) => {
    if (i > 0) ctx.out("");
    for (const line of scorecardLines(card)) ctx.out(line);
  });
  if (view.scorecards.length === 0) ctx.out("no scorecards");
  return 0;
}

function self(ctx: Ctx, args: string[]): number {
  if (args.length > 0) throw new UsageError("evals self takes no arguments");
  let since: string | null;
  try {
    since = parseSince(one(ctx.flags, "since"), Date.now());
  } catch (e) {
    if (e instanceof ScorecardsError) throw new UsageError(e.message);
    throw e;
  }
  const measures = readSelfMeasures(
    {
      store: ctx.store.evals,
      // The registry's plugins too, so their cases are read (E6).
      cases: () =>
        loadAllCases(
          ctx.projectRoot,
          ctx.listPlugins.execute(new ListPluginsQuery()).plugins,
        ).cases,
    },
    since === null ? {} : { since },
  );
  if (ctx.json) {
    ctx.out(JSON.stringify(measures, null, 2));
    return 0;
  }
  for (const line of selfMeasuresLines(measures)) ctx.out(line);
  return 0;
}

/** `evals labelling`: the view, the switch, or one item labelled now (L2). */
async function labelling(ctx: Ctx, args: string[]): Promise<number> {
  const [verb, ...rest] = args;
  if (verb === undefined) return labellingList(ctx);
  if (verb === "run") return labellingRun(ctx, rest);
  if ((verb !== "on" && verb !== "off") || rest.length > 0) {
    throw new UsageError("evals labelling takes on, off or run");
  }
  return labellingSwitch(ctx, verb === "on");
}
