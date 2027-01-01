// `pnpm cli evals scorecard`: scorecards of agents and teams as text (ADR 0162 §2).
import { UsageError } from "../../../../../adapters/in/cli/usage-error.ts";
import { ScorecardsError } from "../../../domain/errors/scorecards.error.ts";
import type { CalibrationBasis } from "../../../domain/model/calibration.ts";
import type {
  Rate,
  Scorecard,
  ScorecardsView,
  ScorecardWeek,
} from "../../../domain/model/scorecard.ts";
import { parseSince } from "../../../domain/model/since.ts";
import { GetScorecardsQuery } from "../../../queries/get-scorecards/get-scorecards.query.ts";
import type { Ctx } from "./flags.cli.ts";
import { num, percent, usd } from "./format.cli.ts";

/** `41/52 79% [66-88%]`, or `0/0 -` when nothing was judged. */
function rate(r: Rate): string {
  return r.n === 0
    ? `${r.pass}/${r.n} -`
    : `${r.pass}/${r.n} ${percent(r.rate)}% [${percent(r.low)}-${percent(r.high)}%]`;
}

const seconds = (x: number | null) => (x === null ? "-" : `${Math.round(x)}s`);

/** `, auto +3 (2 good, 1 mixed)`: tasks rated by a reaction only; empty when none. */
function autoRating(auto: { good: number; mixed: number; bad: number }) {
  const parts = (["good", "mixed", "bad"] as const)
    .filter((k) => auto[k] > 0)
    .map((k) => `${auto[k]} ${k}`);
  const total = auto.good + auto.mixed + auto.bad;
  return total === 0 ? "" : `, auto +${total} (${parts.join(", ")})`;
}

/** One line per dimension of the profile that the bucket holds. */
function dimensionLines(b: ScorecardWeek): string[] {
  const lines: string[] = [];
  if (b.success) lines.push(`success ${rate(b.success)}`);
  if (b.rating) {
    lines.push(
      `rating ${rate(b.rating)}${b.rating.n === 0 ? "" : ` good ${b.rating.good} mixed ${b.rating.mixed} bad ${b.rating.bad}`}${autoRating(b.rating.auto)}`,
    );
  }
  if (b.verified) lines.push(`verified ${rate(b.verified)}`);
  if (b.policy) {
    const p = b.policy;
    lines.push(
      `policy ${rate(p)} denials ${p.denials} (${num(p.denialsPerTask)} per task) timeouts ${p.timeouts} stalls ${p.stalls} retries ${p.retries}`,
    );
  }
  if (b.efficiency) {
    const e = b.efficiency;
    lines.push(
      `efficiency ${usd(e.costPerSuccessUsd)} per success, ${num(e.turnsPerTask)} turns, ${num(e.toolCallsPerTask)} tool calls, ${seconds(e.medianWallSeconds)} median wall`,
    );
  }
  if (b.collaboration) {
    const c = b.collaboration;
    lines.push(
      `collaboration ${num(c.subtasksPerTask)} subtasks, depth ${num(c.meanDepth)} (max ${num(c.maxDepth, 0)}), rework ${num(c.reworkPerTask)}, questions ${num(c.questionsPerTask)}, approvals ${num(c.approvalsPerTask)} per task`,
    );
  }
  for (const [name, tile] of Object.entries(b.judged ?? {})) {
    lines.push(`${name} (${tile.rubric}, judged) ${rate(tile)}${flag(tile)}`);
  }
  return lines;
}

/**
 * What follows a judge's score: ` (uncalibrated)`, or whose labels calibrated
 * it unless they are all the human's. Nothing for other graders.
 */
function flag(g: {
  calibrated?: boolean;
  calibratedBy?: CalibrationBasis;
}): string {
  if (g.calibrated === false) return " (uncalibrated)";
  if (g.calibratedBy === "agent") return " (calibrated on agent labels)";
  if (g.calibratedBy === "mixed") {
    return " (calibrated on agent and human labels)";
  }
  return "";
}

/** The lines of one scorecard: the whole range, a line per week, then the versions. */
export function scorecardLines(card: Scorecard): string[] {
  const lines = [`${card.target} (profile ${card.profile})`];
  const indent = "  ";
  lines.push(`${indent}tasks ${card.total.tasks}`);
  for (const l of dimensionLines(card.total)) lines.push(indent + l);
  lines.push(`${indent}canceled ${card.total.canceled}`);
  for (const w of card.weeks) {
    const parts = [`tasks ${w.tasks}`];
    if (w.success) parts.push(`success ${rate(w.success)}`);
    if (w.rating) parts.push(`rating ${rate(w.rating)}`);
    parts.push(`canceled ${w.canceled}`);
    lines.push(`${indent}${w.week}  ${parts.join("  ")}`);
  }
  for (const v of card.versions) {
    lines.push(
      `${indent}version ${v.sha.slice(0, 7)} ${v.date.slice(0, 10)} ${v.subject}`,
    );
  }
  return lines;
}

export function scorecardCommand(ctx: Ctx, args: string[]): number {
  const [target, ...extra] = args;
  if (extra.length > 0) {
    throw new UsageError("evals scorecard needs at most one <target>");
  }
  const since = ctx.flags.since;
  if (since !== undefined && typeof since !== "string") {
    throw new UsageError("--since needs a value");
  }
  let view: ScorecardsView;
  try {
    view = ctx.features.evals.scorecards.getScorecards.execute(
      new GetScorecardsQuery({
        ...(target && { target }),
        since: parseSince(since, Date.now()),
      }),
    );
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
