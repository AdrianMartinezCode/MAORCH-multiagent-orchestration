import type { Clock } from "../../../shared/clock.ts";
import type { SweepReport } from "../../domain/model/sweep-report.ts";
import type { SweepWorktreesPort } from "../../ports/in/sweep-worktrees.port.ts";
import type { SweepReportRepository } from "../../ports/out/sweep-report.repository.ts";
import type { WorktreeSweepGateway } from "../../ports/out/worktree-sweep.gateway.ts";
import type { SweepWorktreesCommand } from "./sweep-worktrees.command.ts";

/** Plans, with a fetch, and applies the plan. */
export class SweepWorktreesUseCase implements SweepWorktreesPort {
  constructor(
    private readonly sweep: WorktreeSweepGateway,
    private readonly reports: SweepReportRepository,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  async execute({ signal }: SweepWorktreesCommand): Promise<SweepReport> {
    const shared = {
      now: () => this.clock.now(),
      ...(signal && { signal }),
    };
    // Before the plan reads them: what a killed sweep left half removed.
    this.sweep.repairRemovals();
    const noPr = await this.reports.noPrAttempts();
    const plan = await this.sweep.plan({ ...shared, fetch: true, noPr });
    const report = await this.sweep.apply(plan, {
      ...shared,
      report: this.reports,
    });
    await this.reports.rememberNoPr(noPr, report.entries);
    return report;
  }
}
