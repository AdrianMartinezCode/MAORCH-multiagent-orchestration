import type { Report } from "../../domain/model/report.ts";

export class StartInvestigationCommand {
  constructor(readonly report: Report) {}
}
