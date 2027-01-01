// The body of `POST /api/evals/reports`: the arguments of `report_behaviour`.
import { wrongShape } from "../../../../../adapters/in/http/error.mapper.ts";
import type { Caller } from "../../../../../core/shared/caller.ts";
import { OpenReportCommand } from "../../../commands/open-report/open-report.command.ts";
import type { ReportCall } from "../../../domain/model/report.ts";
import { parseReport } from "../turn/report.args.ts";

export class OpenReportRequest {
  private constructor(private readonly report: ReportCall) {}

  /** `body` is undefined when it was not JSON. */
  static parse(body: unknown): OpenReportRequest {
    if (body === undefined) throw wrongShape("body must be JSON");
    const args = (
      typeof body === "object" && body !== null ? body : {}
    ) as Record<string, unknown>;
    const parsed = parseReport(args);
    if ("error" in parsed) throw wrongShape(parsed.error);
    return new OpenReportRequest(parsed.action);
  }

  toCommand(reporter: Caller): OpenReportCommand {
    return new OpenReportCommand({ ...this.report, reporter });
  }
}
