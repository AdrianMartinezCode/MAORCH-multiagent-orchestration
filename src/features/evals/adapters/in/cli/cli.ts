import { UsageError } from "../../../../../adapters/in/cli/commands.ts";
import { ListPluginsQuery } from "../../../../../core/plugin/queries/list-plugins/list-plugins.query.ts";
import type { CliCommand } from "../../../../adapter-types.ts";
import type { FeatureDeps } from "../../../../feature-deps.ts";
import { labellingView, MAX_LABELLING_LIMIT } from "../../../app/labelling.ts";
import { calibrationRows, recordLabel } from "../../../app/labels.ts";
import {
  calibrationLines,
  labellingLines,
  labellingSettingsLine,
  reportListLines,
  scorecardLines,
  selfMeasuresLines,
} from "../../../app/render.ts";
import { openReport, parseReport, reportView } from "../../../app/reports.ts";
import { readSelfMeasures } from "../../../app/self-measures.ts";
import { parseSince, scorecardsView } from "../../../app/view.ts";
import { LabelError } from "../../../domain/errors/label.error.ts";
import { ScorecardsError } from "../../../domain/errors/scorecards.error.ts";
import {
  SAMPLE_CAP_USD,
  SAMPLE_MAX_ITEMS,
} from "../../../domain/model/judge-sample.ts";
import {
  isAmountUsd,
  isLabellingState,
  isRunningLimit,
  LABELLING_STATES,
} from "../../../domain/model/labelling.ts";
import type { ReportStatus } from "../../../ports/store.ts";
import { labelDeps } from "../../out/fs/label-deps.ts";
import { scorecardSources, scorecardsInput } from "../../out/fs/scorecards.ts";
import { loadAllCases } from "../../out/system/service.ts";
import { reportDepsFor } from "../mcp/reports.ts";
import { labelItem, labellingDepsFor } from "../timer/labelling.ts";
import { type Ctx, numberFlag, one } from "./flags.cli.ts";
import { judgeCommand } from "./judge-sample.cli.ts";
import { runs } from "./list-eval-runs.cli.ts";
import { startRun } from "./run-eval.cli.ts";
import { show } from "./show-eval-run.cli.ts";

const REPORT_STATUSES: string[] = ["open", "investigating", "closed"];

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
        return label(ctx, args);
      case "calibration":
        return calibration(ctx, args);
      case "judge":
        return judgeCommand(ctx, args, await judge());
      case "self":
        return self(ctx, args);
      case "report":
        return report(ctx, args, await ctx.taskDeps());
      case "reports":
        return reports(ctx, args);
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

function label(ctx: Ctx, args: string[]): number {
  const [taskId, rubric, verdict, ...extra] = args;
  if (!taskId || !rubric || extra.length > 0) {
    throw new UsageError("evals label needs <task_id> <rubric> pass|fail");
  }
  if (verdict !== "pass" && verdict !== "fail") {
    throw new UsageError(`verdict must be pass or fail, got '${verdict}'`);
  }
  try {
    const { split } = recordLabel(labelDeps(ctx), {
      taskId,
      rubric,
      verdict,
      by: "human",
    });
    ctx.out(`labeled ${taskId} ${rubric} ${verdict} (split ${split})`);
    return 0;
  } catch (e) {
    if (!(e instanceof LabelError)) throw e;
    ctx.err(e.message);
    return 1;
  }
}

function calibration(ctx: Ctx, args: string[]): number {
  if (args.length > 0)
    throw new UsageError("evals calibration takes no arguments");
  const rows = calibrationRows(labelDeps(ctx), one(ctx.flags, "rubric"));
  if (ctx.json) {
    ctx.out(JSON.stringify(rows, null, 2));
    return 0;
  }
  if (rows.length === 0) ctx.out("no judged items");
  else for (const line of calibrationLines(rows)) ctx.out(line);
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
  const maxRunning = numberFlag(
    ctx.flags,
    "max-running",
    isRunningLimit,
    "a whole number above 0",
  );
  const [dailyUsd, taskUsd] = ["daily-usd", "task-usd"].map((name) =>
    numberFlag(ctx.flags, name, isAmountUsd, "a number of USD above 0"),
  );
  const settings = ctx.store.evals.setLabellingSettings({
    enabled: verb === "on",
    ...(maxRunning !== undefined && { maxRunning }),
    ...(dailyUsd !== undefined && { dailyUsd }),
    ...(taskUsd !== undefined && { taskUsd }),
  });
  ctx.out(
    ctx.json
      ? JSON.stringify(settings, null, 2)
      : labellingSettingsLine(settings),
  );
  return 0;
}

async function labellingList(ctx: Ctx): Promise<number> {
  const state = one(ctx.flags, "state");
  if (state !== undefined && !isLabellingState(state)) {
    throw new UsageError(
      `--state must be one of ${LABELLING_STATES.join(", ")}, got '${state}'`,
    );
  }
  const view = labellingView(labellingDepsFor(await ctx.taskDeps()), {
    ...(state !== undefined && { state }),
    limit: MAX_LABELLING_LIMIT,
  });
  if (ctx.json) {
    ctx.out(JSON.stringify(view, null, 2));
    return 0;
  }
  for (const line of labellingLines(view)) ctx.out(line);
  const total = state
    ? view.counts[state]
    : Object.values(view.counts).reduce((a, b) => a + b, 0);
  if (total > view.items.length) {
    ctx.out(`${total - view.items.length} more not shown`);
  }
  return 0;
}

async function labellingRun(ctx: Ctx, args: string[]): Promise<number> {
  const [ref, ...extra] = args;
  if (!ref || extra.length > 0) {
    throw new UsageError("evals labelling run needs <task_id>:<rubric>");
  }
  const agent = one(ctx.flags, "agent");
  const made = labelItem(await ctx.taskDeps(), ref, {
    trial: ctx.flags.trial === true,
    ...(agent !== undefined && { agent }),
  });
  if ("error" in made) {
    ctx.err(made.error);
    return 1;
  }
  ctx.out(ctx.json ? JSON.stringify(made, null, 2) : made.taskId);
  return 0;
}

/** `evals report`: opens a report as the human (ADR 0173); the same service as every other trigger. */
async function report(
  ctx: Ctx,
  args: string[],
  deps: FeatureDeps,
): Promise<number> {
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
  const made = openReport(reportDepsFor(deps), {
    ...parsed.action,
    reporter: "human",
  });
  if ("error" in made) {
    ctx.err(made.error);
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

/** `evals reports`: the inbox, newest first. */
function reports(ctx: Ctx, args: string[]): number {
  if (args.length > 0) throw new UsageError("evals reports takes no arguments");
  const target = one(ctx.flags, "target");
  const status = one(ctx.flags, "status");
  if (status !== undefined && !REPORT_STATUSES.includes(status)) {
    throw new UsageError(
      `--status must be one of ${REPORT_STATUSES.join(", ")}, got '${status}'`,
    );
  }
  const views = ctx.store.evals
    .reports({
      ...(target !== undefined && { target }),
      ...(status !== undefined && { status: status as ReportStatus }),
    })
    .map(reportView);
  if (ctx.json) {
    ctx.out(JSON.stringify({ reports: views }, null, 2));
    return 0;
  }
  for (const line of reportListLines(views)) ctx.out(line);
  if (views.length === 0) ctx.out("no reports");
  return 0;
}
