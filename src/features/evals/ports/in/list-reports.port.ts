import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { Report } from "../../domain/model/report.ts";
import type { ListReportsQuery } from "../../queries/list-reports/list-reports.query.ts";

/** Reports, newest first. */
export interface ListReportsPort extends UseCase<ListReportsQuery, Report[]> {}
