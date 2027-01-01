import type { Report } from "../../domain/model/report.ts";
import type { GetReportPort } from "../../ports/in/get-report.port.ts";
import type { ReportRepository } from "../../ports/out/report.repository.ts";
import type { GetReportQuery } from "./get-report.query.ts";

export class GetReportUseCase implements GetReportPort {
  constructor(private readonly evalReports: Pick<ReportRepository, "get">) {}

  execute({ id }: GetReportQuery): Report | null {
    return this.evalReports.get(id);
  }
}
