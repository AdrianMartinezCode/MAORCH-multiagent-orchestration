import type { ReportStatus } from "../../domain/model/report.ts";

export class ListReportsQuery {
  constructor(
    readonly filter: {
      target?: string;
      status?: ReportStatus;
      reporter?: string;
      limit?: number;
    },
  ) {}
}
