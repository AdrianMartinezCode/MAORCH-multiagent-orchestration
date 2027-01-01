// `evals reports`: the inbox, newest first.
import { UsageError } from "../../../../../adapters/in/cli/commands.ts";
import type { CliCommand } from "../../../../adapter-types.ts";
import type { ReportStatus } from "../../../domain/model/report.ts";
import {
  type ReportView,
  reportView,
} from "../../../domain/model/report-view.ts";
import { ListReportsQuery } from "../../../queries/list-reports/list-reports.query.ts";

type Ctx = Parameters<CliCommand["run"]>[0];

const REPORT_STATUSES: readonly ReportStatus[] = [
  "open",
  "investigating",
  "closed",
];

const isStatus = (v: string): v is ReportStatus =>
  (REPORT_STATUSES as readonly string[]).includes(v);

/** A flag that holds one value, or undefined; a bare flag or a list is a usage error. */
function one(flags: Ctx["flags"], name: string): string | undefined {
  const v = flags[name];
  if (v === undefined) return undefined;
  if (typeof v !== "string") throw new UsageError(`--${name} needs a value`);
  return v;
}

/** One line per report: id, target, kind, status, reporter, the verdict once closed, then what happened. */
function reportListLines(reports: ReportView[]): string[] {
  return reports.map((r) =>
    [
      r.id.padEnd(12),
      r.target.padEnd(18),
      r.kind.padEnd(12),
      r.status.padEnd(13),
      r.reporter.padEnd(10),
      ...(r.verdict !== null
        ? [
            `${r.verdict.verdict}${r.verdict.severity !== null ? ` (${r.verdict.severity})` : ""}`,
          ]
        : r.investigation_task !== null
          ? [`inv ${r.investigation_task}`]
          : []),
      r.what.length > 60 ? `${r.what.slice(0, 57)}...` : r.what,
    ].join(" "),
  );
}

export function reportsCommand(ctx: Ctx, args: string[]): number {
  if (args.length > 0) throw new UsageError("evals reports takes no arguments");
  const target = one(ctx.flags, "target");
  const status = one(ctx.flags, "status");
  if (status !== undefined && !isStatus(status)) {
    throw new UsageError(
      `--status must be one of ${REPORT_STATUSES.join(", ")}, got '${status}'`,
    );
  }
  const views = ctx.features.evals.reports.listReports
    .execute(
      new ListReportsQuery({
        ...(target !== undefined && { target }),
        ...(status !== undefined && { status }),
      }),
    )
    .map(reportView);
  if (ctx.json) {
    ctx.out(JSON.stringify({ reports: views }, null, 2));
    return 0;
  }
  for (const line of reportListLines(views)) ctx.out(line);
  if (views.length === 0) ctx.out("no reports");
  return 0;
}
