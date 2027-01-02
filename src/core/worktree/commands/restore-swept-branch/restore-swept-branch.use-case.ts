import type { RestoredBranch } from "../../domain/model/restored-branch.ts";
import type { RestoreSweptBranchPort } from "../../ports/in/restore-swept-branch.port.ts";
import type { SweepReportRepository } from "../../ports/out/sweep-report.repository.ts";
import type { WorktreeSweepGateway } from "../../ports/out/worktree-sweep.gateway.ts";
import type { RestoreSweptBranchCommand } from "./restore-swept-branch.command.ts";

/** In every repo that saved the name. It never overwrites a branch. */
export class RestoreSweptBranchUseCase implements RestoreSweptBranchPort {
  constructor(
    private readonly sweep: Pick<WorktreeSweepGateway, "restore">,
    private readonly reports: Pick<SweepReportRepository, "entries">,
  ) {}

  async execute({ name }: RestoreSweptBranchCommand): Promise<RestoredBranch> {
    const entries = await this.reports.entries();
    const saved = entries.flatMap((e) => (e.saved ? (e.repo ?? []) : []));
    return this.sweep.restore([...new Set(saved)], name);
  }
}
