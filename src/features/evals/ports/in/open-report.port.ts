import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { OpenReportCommand } from "../../commands/open-report/open-report.command.ts";
import type { OpenedReport } from "../../domain/model/report.ts";

/** Files a report, whatever triggered it (ADR 0173). */
export interface OpenReportPort
  extends UseCase<OpenReportCommand, OpenedReport> {}
