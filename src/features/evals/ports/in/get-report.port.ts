import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { Report } from "../../domain/model/report.ts";
import type { GetReportQuery } from "../../queries/get-report/get-report.query.ts";

export interface GetReportPort extends UseCase<GetReportQuery, Report | null> {}
