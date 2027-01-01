import type { SweepEntry } from "../../domain/model/sweep-report.ts";
import type { GetLastSweepPort } from "../../ports/in/get-last-sweep.port.ts";
import type { SweepReportRepository } from "../../ports/out/sweep-report.repository.ts";
import type { GetLastSweepQuery } from "./get-last-sweep.query.ts";

export class GetLastSweepUseCase implements GetLastSweepPort {
  constructor(
    private readonly reports: Pick<SweepReportRepository, "lastSweep">,
  ) {}

  execute(_query: GetLastSweepQuery): Promise<SweepEntry[]> {
    return this.reports.lastSweep();
  }
}
