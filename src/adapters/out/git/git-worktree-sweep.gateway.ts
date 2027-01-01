import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import type { SweepPlan } from "../../../core/worktree/domain/model/sweep-plan.ts";
import type { SweepReport } from "../../../core/worktree/domain/model/sweep-report.ts";
import type {
  SweepApplyRequest,
  SweepPlanRequest,
  WorktreeSweepGateway,
} from "../../../core/worktree/ports/out/worktree-sweep.gateway.ts";
import { applySweep } from "./sweep-apply.ts";
import type { Gh } from "./sweep-exec.ts";
import { planSweep } from "./sweep-plan.ts";
import type { SweepPorts } from "./sweep-ports.ts";

export type GitWorktreeSweepDeps = SweepPorts & {
  /** Every agent's spec, read again on each call. */
  specs: () => readonly AgentSpec[];
  worktreesDir: string;
  /** Where `runs/` and `data/browser/` go: `<filesDir>/<folder>/`. */
  filesDir: string;
  gh: Gh;
};

/** The `WorktreeSweepGateway` port over git and gh on this machine. */
export class GitWorktreeSweepGateway implements WorktreeSweepGateway {
  constructor(private readonly deps: GitWorktreeSweepDeps) {}

  plan(request: SweepPlanRequest): Promise<SweepPlan> {
    return planSweep({ ...this.deps, ...request });
  }

  apply(plan: SweepPlan, request: SweepApplyRequest): Promise<SweepReport> {
    return applySweep({ ...this.deps, ...request }, plan);
  }
}
