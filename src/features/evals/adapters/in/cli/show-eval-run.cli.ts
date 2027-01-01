// `pnpm cli evals show <run_id>`: a run as a grid, cases by trials, then why each
// one did not pass. A person sees a held-out run whole (ADR 0167).
import { UsageError } from "../../../../../adapters/in/cli/commands.ts";
import type { CalibrationBasis } from "../../../domain/model/calibration.ts";
import type { RunView } from "../../../domain/model/run-view.ts";
import { GetEvalRunQuery } from "../../../queries/get-eval-run/get-eval-run.query.ts";
import type { Ctx } from "./flags.cli.ts";

/** How many lines of a failing check's output a grid shows. */
const REASON_LINES = 6;

const percent = (x: number) => `${Math.round(x * 100)}`;
const pct = (x: number | null) => (x === null ? "-" : `${percent(x)}%`);
const num = (x: number | null) => (x === null ? "-" : x.toFixed(1));
const usd = (x: number | null) => (x === null ? "-" : `$${x.toFixed(2)}`);

/**
 * What follows a judge's grade: ` (uncalibrated)`, or whose labels calibrated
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

/** The grid `evals show` prints; exported for the tests of the text. */
export function runLines(view: RunView): string[] {
  const r = view.run;
  const sha =
    (r.gitSha
      ? `${r.gitSha.slice(0, 7)}${r.dirty ? " (dirty)" : ""}`
      : "no git sha") + (r.ref ? ` ref ${r.ref}` : "");
  const lines = [
    `${r.id}  ${r.target}  ${r.suite}  ${r.status}  trials ${r.trials}  ${usd(r.costUsd)}  ${sha}  by ${r.createdBy}`,
    `pass@1 ${pct(view.passAt1)}  pass^k ${pct(view.passHatK)}  skipped ${view.skipped}`,
  ];
  const p = view.policy;
  lines.push(
    p.n === 0
      ? "policy -"
      : `policy ${p.pass}/${p.n} ${pct(p.rate)} [${pct(p.interval?.low ?? null)}-${pct(p.interval?.high ?? null)}]  denials ${p.totalDenials} (${num(p.denialsPerTask)} per task)`,
  );
  for (const c of view.cases) {
    lines.push(
      "",
      `${c.caseId}  pass@1 ${c.c}/${c.n} ${pct(c.passAt1)}  pass^k ${pct(c.passHatK)}${c.skipped > 0 ? `  skipped ${c.skipped}` : ""}`,
    );
    for (const t of c.trials) {
      const denials = t.denials === null ? "" : `  denials ${t.denials}`;
      lines.push(
        `  ${t.trial}  ${t.verdict.padEnd(7)} ${(t.taskId || "-").padEnd(10)} ${usd(t.costUsd)}${denials}`,
      );
      for (const why of t.reasons) {
        const [first, ...more] = (why.reason ?? why.verdict).split("\n");
        lines.push(`       ${why.dim}: ${first}${flag(why)}`);
        for (const l of more.slice(0, REASON_LINES - 1))
          lines.push(`         ${l}`);
      }
      // A judge grade that passed is not a reason, but its flag is still shown.
      for (const g of t.grades) {
        if (g.verdict === "pass" && flag(g)) {
          lines.push(`       ${g.dim}: pass${flag(g)}`);
        }
      }
    }
  }
  return lines;
}

export function show(ctx: Ctx, args: string[]): number {
  const [id, ...extra] = args;
  if (!id || extra.length > 0)
    throw new UsageError("evals show needs <run_id>");
  const view = ctx.features.evals.runs.getEvalRun.execute(
    new GetEvalRunQuery(id),
  );
  // A person is never given the totals of a held-out run alone.
  if (!view || "heldOut" in view) {
    ctx.err(`no run ${id}`);
    return 1;
  }
  if (ctx.json) {
    ctx.out(JSON.stringify(view, null, 2));
    return 0;
  }
  for (const line of runLines(view)) ctx.out(line);
  return 0;
}
