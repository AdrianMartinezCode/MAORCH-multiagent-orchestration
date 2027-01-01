import type {
  ReportSeverity,
  ReportVerdict,
} from "../../domain/model/report.ts";

export class CloseReportCommand {
  constructor(
    readonly reportId: string,
    readonly verdict: ReportVerdict,
    readonly severity: ReportSeverity | undefined,
    readonly summary: string,
  ) {}
}
