// `pnpm cli evals calibration`: each judge against the labels.
import { UsageError } from "../../../../../adapters/in/cli/usage-error.ts";
import type { CalibrationRow } from "../../../domain/model/calibration.ts";
import { GetCalibrationQuery } from "../../../queries/get-calibration/get-calibration.query.ts";
import { type Ctx, one } from "./flags.cli.ts";

const num = (x: number | null) => (x === null ? "-" : x.toFixed(2));

/** The calibration rows as a table: one line per rubric version and judge model. */
export function calibrationLines(rows: readonly CalibrationRow[]): string[] {
  const body = rows.map((r) => [
    r.rubric,
    r.rubricSha.slice(0, 7),
    r.judgeModel || "-",
    String(r.n),
    num(r.tpr),
    num(r.tnr),
    num(r.kappa),
    !r.calibrated
      ? `uncalibrated (${r.reason})`
      : r.basis === "human"
        ? "calibrated"
        : `calibrated (agent ${r.agentLabels}, human ${r.humanLabels})`,
  ]);
  const table = [
    ["rubric", "sha", "model", "n", "TPR", "TNR", "κ", "flag"],
    ...body,
  ];
  const widths = table[0]?.map((_, i) =>
    Math.max(...table.map((row) => (row[i] ?? "").length)),
  );
  return table.map((row) =>
    row
      .map((cell, i) => cell.padEnd(widths?.[i] ?? 0))
      .join("  ")
      .trimEnd(),
  );
}

export function calibrationCommand(ctx: Ctx, args: string[]): number {
  if (args.length > 0)
    throw new UsageError("evals calibration takes no arguments");
  const rows = ctx.features.evals.labels.getCalibration.execute(
    new GetCalibrationQuery(one(ctx.flags, "rubric")),
  );
  if (ctx.json) {
    ctx.out(JSON.stringify(rows, null, 2));
    return 0;
  }
  if (rows.length === 0) ctx.out("no judged items");
  else for (const line of calibrationLines(rows)) ctx.out(line);
  return 0;
}
