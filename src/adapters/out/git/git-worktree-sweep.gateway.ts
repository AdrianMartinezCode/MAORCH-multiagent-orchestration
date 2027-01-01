import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import type { RestoredBranch } from "../../../core/worktree/domain/model/restored-branch.ts";
import type { SweepPlan } from "../../../core/worktree/domain/model/sweep-plan.ts";
import type { SweepReport } from "../../../core/worktree/domain/model/sweep-report.ts";
import type {
  SweepApplyRequest,
  SweepPlanRequest,
  WorktreeSweepGateway,
} from "../../../core/worktree/ports/out/worktree-sweep.gateway.ts";
import { applySweep } from "./sweep-apply.ts";
import type { Gh } from "./sweep-exec.ts";
import type { ProcessScan } from "./sweep-in-use.ts";
import { findRepos, planSweep } from "./sweep-plan.ts";
import type { SweepPorts } from "./sweep-ports.ts";
import { restoreSaved } from "./sweep-saved.ts";
import { repairRemovals } from "./worktree.ts";

export type GitWorktreeSweepDeps = SweepPorts & {
  /** Every agent's spec, read again on each call. */
  specs: () => readonly AgentSpec[];
  worktreesDir: string;
  /** Where `runs/` and `data/browser/` go: `<filesDir>/<folder>/`. */
  filesDir: string;
  gh: Gh;
  /** The processes that may use a folder; the machine's when not given. */
  readProcesses?: () => Promise<ProcessScan>;
};

/** The `WorktreeSweepGateway` port over git and gh on this machine. */
export class GitWorktreeSweepGateway implements WorktreeSweepGateway {
  constructor(private readonly deps: GitWorktreeSweepDeps) {}

  repairRemovals(): void {
    repairRemovals(this.deps.worktreesDir);
  }

  plan(request: SweepPlanRequest): Promise<SweepPlan> {
    return planSweep({ ...this.deps, ...request });
  }

  apply(plan: SweepPlan, request: SweepApplyRequest): Promise<SweepReport> {
    return applySweep({ ...this.deps, ...request }, plan);
  }

  async restore(
    saved: readonly string[],
    name: string,
  ): Promise<RestoredBranch> {
    const { knownRepos } = await findRepos(this.deps);
    // A repo may be known by nothing but the report once its worktree is gone.
    return restoreSaved([...new Set([...saved, ...knownRepos])], name);
  }
}
