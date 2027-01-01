import type { ReportInput } from "../../domain/model/report.ts";

export class OpenReportCommand {
  constructor(
    readonly report: ReportInput,
    /**
     * Set when no investigation may start: the text to answer why one that was
     * due did not. Without it one may.
     */
    readonly investigationRefusal?: string,
  ) {}
}
