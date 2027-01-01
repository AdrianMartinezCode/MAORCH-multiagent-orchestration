import type { Clock } from "../../../shared/clock.ts";
import type { SweepPlan } from "../../domain/model/sweep-plan.ts";
import type { PlanWorktreeSweepPort } from "../../ports/in/plan-worktree-sweep.port.ts";
import type { SweepReportRepository } from "../../ports/out/sweep-report.repository.ts";
import type { WorktreeSweepGateway } from "../../ports/out/worktree-sweep.gateway.ts";
import type { PlanWorktreeSweepQuery } from "./plan-worktree-sweep.query.ts";

export class PlanWorktreeSweepUseCase implements PlanWorktreeSweepPort {
  constructor(
    private readonly sweep: Pick<WorktreeSweepGateway, "plan">,
    private readonly reports: Pick<SweepReportRepository, "noPrAttempts">,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  async execute(_query: PlanWorktreeSweepQuery): Promise<SweepPlan> {
    return this.sweep.plan({
      fetch: false,
      now: () => this.clock.now(),
      // So that the PRs shown are those a sweep would try.
      noPr: await this.reports.noPrAttempts(),
    });
  }
}
