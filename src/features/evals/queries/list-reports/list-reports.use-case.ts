import type { Report } from "../../domain/model/report.ts";
import type { ListReportsPort } from "../../ports/in/list-reports.port.ts";
import type { ReportRepository } from "../../ports/out/report.repository.ts";
import type { ListReportsQuery } from "./list-reports.query.ts";

export class ListReportsUseCase implements ListReportsPort {
  constructor(private readonly evalReports: Pick<ReportRepository, "list">) {}

  execute({ filter }: ListReportsQuery): Report[] {
    return this.evalReports.list(filter);
  }
}
