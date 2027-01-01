import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { CloseReportCommand } from "../../commands/close-report/close-report.command.ts";

/** Closes every report of an investigation and tells the agents that filed one. */
export interface CloseReportPort
  extends UseCase<CloseReportCommand, { closed: string[] }> {}
